import { createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { bootstrapEmail, digest, hashPassword, matchesPassword, normalizeEmail, validPassword, validSecret } from "./admin-accounts.mjs";
import { appendAudit, reply, transaction } from "./admin-data.mjs";
import { mailConfig, retireChallenges, sendAccountMail } from "./admin-verification.mjs";

const expired = () => reply(410, { error: "Recovery expired. Request a new code." });
const randomToken = () => randomBytes(32).toString("hex");
const mac = (key, purpose, value) => createHmac("sha256", key).update("recovery:" + purpose + ":" + value).digest();
const audit = (client, email, action, extra = {}) => appendAudit(client, "Account recovery", "users", action, email,
  { ...extra, primaryAdministrator: email === bootstrapEmail });

// Keep SMTP latency and delivery errors out of public responses.
function notify(config, email, message) {
  const label = message.purpose === "reset" ? "Recovery code" : "Password change notification";
  void sendAccountMail(config, { ...message, email }).then(sent =>
    transaction(client => audit(client, email, label + (sent ? " sent" : " delivery failed")))
  ).catch(() => console.error("Could not record recovery mail status."));
}

async function requestCode(config, email, ip) {
  if (!email) return reply(400, { error: "Enter a valid email address." });
  const start = Date.now();
  const challenge = randomToken();
  const code = randomInt(1_000_000).toString().padStart(6, "0");
  const emailHash = digest(email);
  const ipHash = mac(config.key, "ip", ip);
  const result = await transaction(async client => {
    // Lock each rate-limit bucket before counting, even for unknown addresses.
    await client.query("SELECT pg_advisory_xact_lock(854432, $1)", [ipHash.readInt32BE()]);
    await client.query("SELECT pg_advisory_xact_lock(854433, $1)", [emailHash.readInt32BE()]);
    await client.query("DELETE FROM aipq.admin_password_recovery WHERE created_at < now() - interval '20 minutes' AND expires_at < now()");
    const { rows: [limits] } = await client.query(`
      SELECT ceil(extract(epoch FROM greatest(
        max(created_at) FILTER (WHERE email_hash = $1) + interval '60 seconds',
        CASE WHEN count(*) FILTER (WHERE email_hash = $1) >= 5
          THEN min(created_at) FILTER (WHERE email_hash = $1) + interval '15 minutes' END,
        CASE WHEN count(*) FILTER (WHERE ip_hash = $2) >= 20
          THEN min(created_at) FILTER (WHERE ip_hash = $2) + interval '15 minutes' END
      ) - now()))::int AS seconds
      FROM aipq.admin_password_recovery WHERE (email_hash = $1 OR ip_hash = $2)
        AND created_at > now() - interval '15 minutes'
    `, [emailHash, ipHash]);
    if (limits.seconds > 0) return { wait: limits.seconds };
    const { rows: [user] } = await client.query("SELECT id FROM aipq.admin_users WHERE email = $1 AND active FOR UPDATE", [email]);
    await client.query(`UPDATE aipq.admin_password_recovery SET consumed_at = now()
      WHERE email_hash = $1 AND consumed_at IS NULL AND grant_hash IS NULL`, [emailHash]);
    const { rows: [record] } = await client.query(`
      INSERT INTO aipq.admin_password_recovery (id, user_id, email_hash, ip_hash, code_hash)
      VALUES ($1,$2,$3,$4,$5) RETURNING expires_at
    `, [digest(challenge), user?.id ?? null, emailHash, ipHash, mac(config.key, "code", challenge + code)]);
    if (user) await audit(client, email, "Password reset requested");
    return { deliver: Boolean(user), expiresAt: record.expires_at };
  });
  if (result.wait) return reply(429, {}, { "Retry-After": String(result.wait) });
  await delay(Math.max(0, 300 - (Date.now() - start)));
  if (result.deliver) notify(config, email, { purpose: "reset", code });
  return reply(202, { challenge, expiresAt: result.expiresAt, maskedEmail: email.replace(/^(.).*@/, "$1***@") });
}

// Lock the user before the challenge, matching account edits and first-login verification.
async function lockAccount(client, id) {
  const { rows: [user] } = await client.query(`
    SELECT id, email, password_hash FROM aipq.admin_users WHERE active
      AND id = (SELECT user_id FROM aipq.admin_password_recovery WHERE id = $1) FOR UPDATE
  `, [id]);
  return user;
}

async function verifyCode(config, { challenge, code }) {
  if (!validSecret(challenge) || typeof code !== "string" || !/^\d{6}$/.test(code)) return expired();
  const id = digest(challenge);
  return transaction(async client => {
    const user = await lockAccount(client, id);
    const { rows: [record] } = await client.query(`
      SELECT attempts, code_hash FROM aipq.admin_password_recovery
      WHERE id = $1 AND consumed_at IS NULL AND grant_hash IS NULL AND expires_at > clock_timestamp() FOR UPDATE
    `, [id]);
    if (!record) return expired();
    if (!timingSafeEqual(record.code_hash, mac(config.key, "code", challenge + code)) || !user) {
      const blocked = record.attempts >= 4;
      await client.query(`UPDATE aipq.admin_password_recovery SET attempts = attempts + 1,
        consumed_at = CASE WHEN attempts >= 4 THEN now() END WHERE id = $1`, [id]);
      if (user) await audit(client, user.email, blocked ? "Recovery attempt limit reached" : "Recovery code rejected");
      return blocked ? expired() : reply(422, {});
    }
    const grant = randomToken();
    await client.query(`UPDATE aipq.admin_password_recovery SET grant_hash = $2,
      expires_at = clock_timestamp() + interval '5 minutes' WHERE id = $1`, [id, digest(grant)]);
    await audit(client, user.email, "Recovery code verified");
    return reply(200, { grant });
  });
}

async function resetPassword(config, { challenge, grant, password, confirmation }) {
  if (!validSecret(challenge) || !validSecret(grant)) return expired();
  if (!validPassword(password) || password !== confirmation) return reply(400, {});
  const id = digest(challenge);
  const result = await transaction(async client => {
    const user = await lockAccount(client, id);
    if (!user) return expired();
    const valid = await client.query(`SELECT 1 FROM aipq.admin_password_recovery WHERE id = $1
      AND grant_hash = $2 AND email_hash = $3 AND consumed_at IS NULL AND expires_at > clock_timestamp() FOR UPDATE`,
    [id, digest(grant), digest(user.email)]);
    if (!valid.rowCount) return expired();
    if (await matchesPassword(password, user.password_hash)) return reply(409, {});
    const hash = await hashPassword(password);
    await client.query(`UPDATE aipq.admin_users SET password_hash = $2,
      email_verified_at = coalesce(email_verified_at, now()), legacy_email_access = false WHERE id = $1`, [user.id, hash]);
    await client.query("UPDATE aipq.admin_password_recovery SET consumed_at = now() WHERE user_id = $1 AND consumed_at IS NULL", [user.id]);
    await retireChallenges(client, user.id);
    await client.query("DELETE FROM aipq.admin_login_attempts WHERE email_hash = $1", [digest(user.email)]);
    const sessions = await client.query("DELETE FROM aipq.admin_sessions WHERE user_id = $1", [user.id]);
    await audit(client, user.email, "Password reset completed", { sessionsRevoked: sessions.rowCount });
    return { email: user.email };
  });
  if (result.status) return result;
  notify(config, result.email, { purpose: "changed", changedAt: new Date().toISOString() });
  return reply(204);
}

export function recoverPassword(body) {
  const config = mailConfig();
  if (!config) return reply(503, {});
  if (body.action === "request") return requestCode(config, normalizeEmail(body.email), body.ip || "unknown");
  if (body.action === "verify") return verifyCode(config, body);
  if (body.action === "reset") return resetPassword(config, body);
  return reply(400, {});
}
