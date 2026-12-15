import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { appendAudit, reply, transaction } from "./admin-data.mjs";

const secret = (value) => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
const digest = (value) => createHash("sha256").update(value).digest();
const codeHash = (challenge, code) => createHmac("sha256", process.env.ADMIN_EMAIL_CODE_KEY)
  .update(challenge).update(code).digest();
const expired = () => reply(410, { error: "This code is no longer valid. Sign in again." });
const unavailable = () => reply(503, { error: "Verification is unavailable." });

export async function retireChallenges(client, userId) {
  await client.query(`UPDATE aipq.admin_email_verifications SET consumed_at = now()
    WHERE user_id = $1 AND consumed_at IS NULL`, [userId]);
}

export function mailConfig() {
  const { ADMIN_EMAIL_RELAY_URL: url, ADMIN_EMAIL_RELAY_TOKEN: token, ADMIN_EMAIL_CODE_KEY: key } = process.env;
  if (!secret(token) || !secret(key) || token === key || !URL.canParse(url)) return null;
  const endpoint = new URL(url);
  if (endpoint.protocol !== "https:" || endpoint.username || endpoint.password) return null;
  return { endpoint, token, key };
}

export async function sendAccountMail({ endpoint, token }, message) {
  try {
    const response = await fetch(endpoint, {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(12_000),
      headers: { "Content-Type": "application/json", "X-Verification-Token": token },
      body: JSON.stringify(message),
    });
    await response.body?.cancel();
    return response.status === 204;
  } catch {
    return false;
  }
}

// Serialize issuance on the account. Only contact SMTP after releasing the lock.
async function issue(client, user) {
  const config = mailConfig();
  if (!config) return unavailable();

  const { rows: [limit] } = await client.query(`
    SELECT ceil(extract(epoch FROM greatest(
      max(created_at) + interval '60 seconds',
      CASE WHEN count(*) >= 5 THEN min(created_at) + interval '15 minutes' END
    ) - now()))::int AS seconds
    FROM aipq.admin_email_verifications
    WHERE user_id = $1 AND created_at > now() - interval '15 minutes'
  `, [user.id]);
  if (limit.seconds > 0) return reply(429, { error: "Wait before requesting another code." }, { "Retry-After": String(limit.seconds) });

  const challenge = randomBytes(32).toString("hex");
  const code = randomInt(1_000_000).toString().padStart(6, "0");
  const id = digest(challenge);
  await retireChallenges(client, user.id);
  const { rows: [record] } = await client.query(`
    INSERT INTO aipq.admin_email_verifications (id, user_id, email, code_hash)
    VALUES ($1, $2, $3, $4) RETURNING expires_at
  `, [id, user.id, user.email, codeHash(challenge, code)]);
  await appendAudit(client, user.email, "users", "Email verification requested", user.email);

  return async function deliver() {
    if (await sendAccountMail(config, { email: user.email, code })) {
      return reply(202, { challenge, maskedEmail: user.email.replace(/^(.).*@/, "$1***@"), expiresAt: record.expires_at });
    }
    await transaction(async (db) => {
      await db.query("UPDATE aipq.admin_email_verifications SET consumed_at = now() WHERE id = $1", [id]);
      await appendAudit(db, user.email, "users", "Verification delivery failed", user.email);
    });
    return unavailable();
  };
}

async function withDelivery(run) {
  const result = await transaction(run);
  return typeof result === "function" ? result() : result;
}

export function beginVerification(user, email, createSession, invalid) {
  return withDelivery(async (client) => {
    const { rows: [account] } = await client.query(`
      SELECT id, email, email_verified_at, legacy_email_access FROM aipq.admin_users
      WHERE id = $1 AND active AND password_hash = $2 AND email = $3 FOR UPDATE
    `, [user.id, user.password_hash, email]);
    if (!account) return invalid;
    if (account.email_verified_at || account.legacy_email_access) return createSession(client, account);
    return issue(client, account);
  });
}

export async function continueVerification({ action, challenge, code }, createSession) {
  if (!secret(challenge)) return expired();
  if (action === "verify" && (typeof code !== "string" || !/^\d{6}$/.test(code))) {
    return reply(400, { error: "Enter a six-digit code." });
  }
  const id = digest(challenge);
  return withDelivery(async (client) => {
    const { rows: [user] } = await client.query(`
      SELECT id, email, last_sign_in IS NULL AS first_login FROM aipq.admin_users WHERE active AND email_verified_at IS NULL
        AND NOT legacy_email_access AND id = (SELECT user_id FROM aipq.admin_email_verifications WHERE id = $1)
      FOR UPDATE
    `, [id]);
    if (!user) return expired();
    const { rows: [record] } = await client.query(`
      SELECT attempts, code_hash FROM aipq.admin_email_verifications
      WHERE id = $1 AND email = $2 AND consumed_at IS NULL AND expires_at > clock_timestamp() FOR UPDATE
    `, [id, user.email]);
    if (!record) return expired();
    if (action === "resend") return issue(client, user);
    if (!secret(process.env.ADMIN_EMAIL_CODE_KEY)) return unavailable();
    if (!timingSafeEqual(record.code_hash, codeHash(challenge, code))) {
      await client.query(`UPDATE aipq.admin_email_verifications SET attempts = attempts + 1,
        consumed_at = CASE WHEN attempts >= 4 THEN now() END WHERE id = $1`, [id]);
      await appendAudit(client, user.email, "users", "Incorrect verification code", user.email);
      return record.attempts >= 4 ? expired() : reply(422, { error: "Incorrect verification code." });
    }
    await retireChallenges(client, user.id);
    await client.query("UPDATE aipq.admin_users SET email_verified_at = now() WHERE id = $1", [user.id]);
    await appendAudit(client, user.email, "users", "Email verified", user.email);
    return createSession(client, user);
  });
}
