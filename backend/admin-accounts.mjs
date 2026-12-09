import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { registerPool } from "./register.mjs";
import { appendAudit, requireInput, transaction } from "./admin-data.mjs";

const bootstrapEmail = "aipqdatabases@gmail.com";
const sessionSeconds = 8 * 60 * 60;
const attemptSeconds = 15 * 60;
const maxAttempts = 10;
const deriveKey = promisify(scrypt);
const scryptOptions = { N: 2 ** 15, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const dummySalt = randomBytes(16);
const dummyKey = Buffer.alloc(64);
let lastCleanup = 0;

export function validSecret(value) {
  return typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
}

function digest(value) {
  return createHash("sha256").update(value).digest();
}

function normalizeEmail(value) {
  if (typeof value !== "string" || value.length > 254) return null;
  const email = value.trim().toLowerCase();
  return /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(email) ? email : null;
}

function validPassword(value) {
  if (typeof value !== "string" || value.length > 256) return false;
  const length = Array.from(value).length;
  return length >= 15 && length <= 128;
}

async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await deriveKey(password, salt, 64, scryptOptions);
  return `scrypt-v1.${salt.toString("hex")}.${key.toString("hex")}`;
}

async function matchesPassword(password, storedHash) {
  const parts = storedHash?.match(/^scrypt-v1\.([a-f0-9]{32})\.([a-f0-9]{128})$/);
  const salt = parts ? Buffer.from(parts[1], "hex") : dummySalt;
  const key = parts ? Buffer.from(parts[2], "hex") : dummyKey;
  const candidate = await deriveKey(password, salt, key.length, scryptOptions);
  return timingSafeEqual(candidate, key) && Boolean(parts);
}

export async function bootstrapAdmin(client, password, serviceToken) {
  if (password === undefined && !validSecret(serviceToken)) return;
  const existing = await client.query("SELECT 1 FROM aipq.admin_users WHERE email = $1 AND role = 'admin'", [bootstrapEmail]);
  if (existing.rowCount) return;
  if (!validPassword(password)) {
    throw new BootstrapPasswordError();
  }
  await client.query(`
    INSERT INTO aipq.admin_users (id, email, role, password_hash) VALUES ($1, $2, 'admin', $3)
  `, [randomUUID(), bootstrapEmail, await hashPassword(password)]);
}

export class BootstrapPasswordError extends Error {
  constructor() {
    super("Set ADMIN_BOOTSTRAP_PASSWORD to a password of 15 to 128 characters before the first admin deployment.");
  }
}

const reply = (status, body, headers) => ({ status, body, headers });

export async function signIn(body) {
  const email = normalizeEmail(body?.email);
  const password = body?.password;
  const invalid = reply(401, { error: "Email or password is incorrect." });
  if (!email || !validPassword(password)) return invalid;

  const pool = registerPool();
  if (Date.now() - lastCleanup >= 60_000) {
    lastCleanup = Date.now();
    await pool.query("DELETE FROM aipq.admin_login_attempts WHERE expires_at <= now()");
    await pool.query("DELETE FROM aipq.admin_sessions WHERE expires_at <= now()");
  }
  const emailHash = digest(email);
  const attempt = await pool.query(`
    INSERT INTO aipq.admin_login_attempts AS login (email_hash, attempts, expires_at)
    VALUES ($1, 1, now() + $2 * interval '1 second')
    ON CONFLICT (email_hash) DO UPDATE SET
      attempts = CASE WHEN login.expires_at <= now() THEN 1 ELSE login.attempts + 1 END,
      expires_at = CASE WHEN login.expires_at <= now() THEN EXCLUDED.expires_at ELSE login.expires_at END
    WHERE login.expires_at <= now() OR login.attempts < $3
  `, [emailHash, attemptSeconds, maxAttempts]);
  if (!attempt.rowCount) {
    return reply(429, { error: "Too many sign-in attempts. Try again in 15 minutes." }, { "Retry-After": String(attemptSeconds) });
  }

  const { rows: [user] } = await pool.query(`
    SELECT id, password_hash FROM aipq.admin_users WHERE email = $1 AND active
  `, [email]);
  if (!await matchesPassword(password, user?.password_hash)) return invalid;

  const token = randomBytes(32).toString("hex");
  const signedIn = await transaction(async (client) => {
    const updated = await client.query(`
      UPDATE aipq.admin_users SET last_sign_in = now() WHERE id = $1 AND active AND password_hash = $2
    `, [user.id, user.password_hash]);
    if (!updated.rowCount) return false;
    await client.query(`
      INSERT INTO aipq.admin_sessions (token_hash, user_id, expires_at)
      VALUES ($1, $2, now() + $3 * interval '1 second')
    `, [digest(token), user.id, sessionSeconds]);
    await client.query("DELETE FROM aipq.admin_login_attempts WHERE email_hash = $1", [emailHash]);
    await appendAudit(client, email, "users", "Signed in", email);
    return true;
  });
  if (!signedIn) return invalid;
  return reply(201, { token, maxAge: sessionSeconds });
}

export async function sessionUser(token) {
  if (!validSecret(token)) return null;
  const { rows: [user] } = await registerPool().query(`
    SELECT users.email, users.role FROM aipq.admin_sessions AS sessions
    JOIN aipq.admin_users AS users ON users.id = sessions.user_id
    WHERE sessions.token_hash = $1 AND sessions.expires_at > now() AND users.active
  `, [digest(token)]);
  return user ?? null;
}

export async function signOut(token) {
  if (validSecret(token)) {
    await registerPool().query("DELETE FROM aipq.admin_sessions WHERE token_hash = $1", [digest(token)]);
  }
  return reply(204);
}

export async function listUsers() {
  const { rows } = await registerPool().query(`
    SELECT email, role, active, last_sign_in AS "lastSignIn" FROM aipq.admin_users ORDER BY role, email
  `);
  return reply(200, { users: rows });
}

export async function createStaff(body, actor) {
  const email = normalizeEmail(body?.email);
  if (!email) return reply(400, { error: "Enter a valid email address." });
  if (!validPassword(body?.password)) return reply(400, { error: "Use a password of 15 to 128 characters." });
  const passwordHash = await hashPassword(body.password);
  return transaction(async (client) => {
    const { rows: [user] } = await client.query(`
      INSERT INTO aipq.admin_users (id, email, role, password_hash) VALUES ($1, $2, 'staff', $3)
      ON CONFLICT (email) DO NOTHING RETURNING email, role
    `, [randomUUID(), email, passwordHash]);
    if (!user) return reply(409, { error: "An account already uses that email address." });
    await appendAudit(client, actor, "users", "Staff account created", email);
    return reply(201, { user });
  });
}

export async function changeStaffStatus(body, actor) {
  const email = normalizeEmail(body.email);
  requireInput(email && typeof body.active === "boolean", "Choose a staff account and status.");
  return transaction(async (client) => {
    const { rows: [user] } = await client.query(`
      UPDATE aipq.admin_users SET active = $2 WHERE email = $1 AND role = 'staff' AND active <> $2
      RETURNING id, email, role, active
    `, [email, body.active]);
    requireInput(user, "No staff account matches that status change.", 409);
    if (!user.active) await client.query("DELETE FROM aipq.admin_sessions WHERE user_id = $1", [user.id]);
    await appendAudit(client, actor, "users", user.active ? "Staff reactivated" : "Staff deactivated", email);
    return reply(200, { email: user.email, role: user.role, active: user.active });
  });
}
