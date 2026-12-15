import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { registerPool } from "./register.mjs";
import { appendAudit, requireInput, transaction } from "./admin-data.mjs";
import { permissions } from "./admin-permissions.mjs";
import { beginVerification, continueVerification, mailConfig, retireChallenges, sendAccountMail } from "./admin-verification.mjs";

export const bootstrapEmail = "aipqdatabases@gmail.com";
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

export function digest(value) {
  return createHash("sha256").update(value).digest();
}

export function normalizeEmail(value) {
  if (typeof value !== "string" || value.length > 254) return null;
  const email = value.trim().toLowerCase();
  return /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(email) ? email : null;
}

export function validPassword(value) {
  if (typeof value !== "string" || value.length > 256) return false;
  const length = Array.from(value).length;
  return length >= 15 && length <= 128;
}

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await deriveKey(password, salt, 64, scryptOptions);
  return `scrypt-v1.${salt.toString("hex")}.${key.toString("hex")}`;
}

export async function matchesPassword(password, storedHash) {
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
  if (body?.action === "verify" || body?.action === "resend") {
    return continueVerification(body, createSession);
  }
  const email = normalizeEmail(body?.email);
  const password = body?.password;
  const invalid = reply(401, { error: "Email or password is incorrect." });
  if (!email || !validPassword(password)) return invalid;

  const pool = registerPool();
  if (Date.now() - lastCleanup >= 60_000) {
    lastCleanup = Date.now();
    await pool.query("DELETE FROM aipq.admin_login_attempts WHERE expires_at <= now()");
    await pool.query("DELETE FROM aipq.admin_sessions WHERE expires_at <= now()");
    await pool.query("DELETE FROM aipq.admin_email_verifications WHERE created_at <= now() - interval '15 minutes'");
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

  return beginVerification(user, email, createSession, invalid);
}

// Both sign-in paths hold the account row lock until the session commits.
async function createSession(client, { id, email, first_login }) {
  const token = randomBytes(32).toString("hex");
  await client.query("UPDATE aipq.admin_users SET last_sign_in = now() WHERE id = $1", [id]);
  await client.query(`
    INSERT INTO aipq.admin_sessions (token_hash, user_id, expires_at, prompt_password_change)
    VALUES ($1, $2, now() + $3 * interval '1 second', $4)
  `, [digest(token), id, sessionSeconds, Boolean(first_login && email !== bootstrapEmail)]);
  await client.query("DELETE FROM aipq.admin_login_attempts WHERE email_hash = $1", [digest(email)]);
  await appendAudit(client, email, "users", "Signed in", email);
  return reply(201, { token, maxAge: sessionSeconds });
}

export async function sessionUser(token) {
  if (!validSecret(token)) return null;
  const { rows: [user] } = await registerPool().query(`
    SELECT users.email, users.role, roles.name AS "roleName", roles.permissions,
      sessions.prompt_password_change AS "promptPasswordChange" FROM aipq.admin_sessions AS sessions
    JOIN aipq.admin_users AS users ON users.id = sessions.user_id
    JOIN aipq.admin_roles AS roles ON roles.id = users.role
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
    SELECT email, role, active, last_sign_in AS "lastSignIn", email = $1 AS protected
    FROM aipq.admin_users ORDER BY created_at, email
  `, [bootstrapEmail]);
  const { rows: roles } = await registerPool().query(`
    SELECT id, name, description, permissions, builtin FROM aipq.admin_roles ORDER BY builtin DESC, created_at, name
  `);
  return reply(200, { users: rows, roles });
}

export async function createStaff(body, actor) {
  const email = normalizeEmail(body?.email);
  if (!email) return reply(400, { error: "Enter a valid email address." });
  if (!validPassword(body?.password)) return reply(400, { error: "Use a password of 15 to 128 characters." });
  const sendLogin = body.sendLogin === true;
  if (sendLogin && !/^[A-HJ-NP-Za-km-np-z2-9!@#$%&*?]{20}$/.test(body.password)) {
    return reply(400, { error: "Generate an initial password before emailing sign-in details." });
  }
  const passwordHash = await hashPassword(body.password);
  const created = await transaction(async (client) => {
    const role = body.role ?? "staff";
    requireInput(typeof role === "string" && role.length <= 60, "Choose a valid role.");
    const selected = await client.query("SELECT id FROM aipq.admin_roles WHERE id = $1", [role]);
    requireInput(selected.rowCount, "Choose an existing role.");
    const { rows: [user] } = await client.query(`
      INSERT INTO aipq.admin_users (id, email, role, password_hash) VALUES ($1, $2, $4, $3)
      ON CONFLICT (email) DO NOTHING RETURNING email, role
    `, [randomUUID(), email, passwordHash, role]);
    if (!user) return reply(409, { error: "An account already uses that email address." });
    await appendAudit(client, actor, "users", "User account created", email, { role });
    return reply(201, { user });
  }, { serialize: true });
  if (created.status !== 201 || !sendLogin) return created;

  // Send only after commit. A delivery failure must not turn a successful insert into a retry.
  const config = mailConfig();
  const accepted = config && await sendAccountMail(config, { purpose: "welcome", email, password: body.password });
  const delivery = accepted ? "accepted" : "unconfirmed";
  await transaction(client => appendAudit(client, actor, "users", "Sign-in details email", email, { delivery }))
    .catch(() => console.error("Could not record sign-in email status."));
  return reply(201, { ...created.body, delivery });
}

export async function changeStaffStatus(body, actor) {
  const email = normalizeEmail(body.email);
  requireInput(email, "Choose a valid user account.");
  requireInput(email !== bootstrapEmail && email !== actor, "The primary administrator and your own account are protected from changes here.", 409);
  const has = (key) => Object.hasOwn(body, key);
  requireInput(["active", "role", "newEmail", "password"].some(has), "Choose an account change.");
  if (has("active")) requireInput(typeof body.active === "boolean", "Choose a valid account status.");
  if (has("role")) requireInput(typeof body.role === "string" && body.role.length <= 60, "Choose a valid role.");
  const newEmail = has("newEmail") ? normalizeEmail(body.newEmail) : email;
  requireInput(newEmail, "Enter a valid email address.");
  if (has("password")) requireInput(validPassword(body.password), "Use a password of 15 to 128 characters.");
  const passwordHash = has("password") ? await hashPassword(body.password) : null;
  return transaction(async (client) => {
    const { rows: [previous] } = await client.query("SELECT * FROM aipq.admin_users WHERE email = $1 FOR UPDATE", [email]);
    requireInput(previous, "This user no longer exists. Refresh and try again.", 409);
    // Check the previous values to avoid overwriting another administrator's changes.
    if (body.expected) requireInput(body.expected.role === previous.role && body.expected.active === previous.active,
      "This account changed since you opened it. Refresh and try again.", 409);
    const role = body.role ?? previous.role;
    requireInput((await client.query("SELECT id FROM aipq.admin_roles WHERE id = $1", [role])).rowCount, "Choose an existing role.");
    requireInput(!(await client.query("SELECT 1 FROM aipq.admin_users WHERE email = $1 AND id <> $2", [newEmail, previous.id])).rowCount,
      "An account already uses that email address.", 409);
    const { rows: [user] } = await client.query(`
      UPDATE aipq.admin_users SET email = $2, role = $3, active = $4, password_hash = COALESCE($5, password_hash),
        email_verified_at = CASE WHEN email = $2 THEN email_verified_at END,
        legacy_email_access = legacy_email_access AND email = $2
      WHERE id = $1 RETURNING id, email, role, active
    `, [previous.id, newEmail, role, body.active ?? previous.active, passwordHash]);
    if (!user.active || role !== previous.role || newEmail !== email || passwordHash) {
      await client.query("DELETE FROM aipq.admin_sessions WHERE user_id = $1", [user.id]);
      await retireChallenges(client, user.id);
      await client.query("UPDATE aipq.admin_password_recovery SET consumed_at = now() WHERE user_id = $1 AND consumed_at IS NULL", [user.id]);
    }
    const changes = { previousRole: previous.role, role, active: user.active, email: newEmail, passwordReset: Boolean(passwordHash) };
    await appendAudit(client, actor, "users", "User account updated", email, changes);
    return reply(200, { email: user.email, role: user.role, active: user.active });
  }, { serialize: true });
}

export async function saveRole(body, actor, editing = false) {
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const description = typeof body.description === "string" ? body.description.trim() : "";
  requireInput(name.length > 0 && name.length <= 60 && !name.includes("\0"), "Enter a role name of 1 to 60 characters.");
  requireInput(description.length <= 240 && !description.includes("\0"), "Keep the description within 240 characters.");
  requireInput(Array.isArray(body.permissions) && body.permissions.length <= permissions.length
    && body.permissions.every((permission) => permissions.includes(permission)), "Choose valid system permissions.");
  const selected = [...new Set(body.permissions)].sort();
  requireInput(!selected.includes("import.run") || ["certificates", "centres", "memberships"].some((key) => selected.includes(`${key}.manage`)),
    "Imports require management access to at least one import register.");
  if (editing) requireInput(typeof body.id === "string" && body.id.length <= 60, "Choose a valid role.");
  return transaction(async (client) => {
    const id = editing ? body.id : randomUUID();
    let previous;
    if (editing) {
      previous = (await client.query("SELECT * FROM aipq.admin_roles WHERE id = $1 FOR UPDATE", [id])).rows[0];
      requireInput(previous && !previous.builtin, "Predefined roles cannot be edited.", 409);
      requireInput(!(await client.query("SELECT 1 FROM aipq.admin_users WHERE email = $1 AND role = $2", [actor, id])).rowCount,
        "You cannot edit your own assigned role. Ask another administrator.", 409);
      requireInput(body.expected && body.expected.name === previous.name && body.expected.description === previous.description
        && Array.isArray(body.expected.permissions) && JSON.stringify([...body.expected.permissions].sort()) === JSON.stringify([...previous.permissions].sort()),
      "This role changed since you opened it. Refresh and try again.", 409);
    }
    requireInput(!(await client.query("SELECT 1 FROM aipq.admin_roles WHERE lower(name) = lower($1) AND id <> $2", [name, id])).rowCount,
      "A role already uses that name.", 409);
    const { rows: [role] } = editing
      ? await client.query(`UPDATE aipq.admin_roles SET name = $2, description = $3, permissions = $4 WHERE id = $1
          RETURNING id, name, description, permissions, builtin`, [id, name, description, selected])
      : await client.query(`INSERT INTO aipq.admin_roles (id, name, description, permissions) VALUES ($1, $2, $3, $4)
          RETURNING id, name, description, permissions, builtin`, [id, name, description, selected]);
    if (editing) await client.query("DELETE FROM aipq.admin_sessions WHERE user_id IN (SELECT id FROM aipq.admin_users WHERE role = $1)", [id]);
    await appendAudit(client, actor, "users", editing ? "Role updated" : "Role created", name,
      { role: id, permissions: selected, ...(previous ? { previousPermissions: previous.permissions } : {}) });
    return reply(editing ? 200 : 201, { role });
  }, { serialize: true });
}

export async function deleteRole({ id, replacementRole }, actor) {
  requireInput(typeof id === "string" && id.length <= 60, "Choose a valid role.");
  return transaction(async (client) => {
    const { rows: [role] } = await client.query("SELECT name, builtin FROM aipq.admin_roles WHERE id = $1", [id]);
    requireInput(role, "This role no longer exists. Refresh and try again.", 409);
    requireInput(!role.builtin, "Predefined roles cannot be deleted.", 409);

    const assigned = await client.query("SELECT 1 FROM aipq.admin_users WHERE role = $1 LIMIT 1", [id]);
    let reassigned = 0;
    if (assigned.rowCount) {
      requireInput(typeof replacementRole === "string" && replacementRole.length <= 60 && replacementRole !== id,
        "Choose a different role for the assigned users.");
      const replacement = await client.query("SELECT 1 FROM aipq.admin_roles WHERE id = $1", [replacementRole]);
      requireInput(replacement.rowCount, "Choose an existing replacement role.");
      const { rows: [result] } = await client.query(`
        WITH moved AS (
          UPDATE aipq.admin_users SET role = $2 WHERE role = $1 RETURNING id
        ), revoked AS (
          DELETE FROM aipq.admin_sessions WHERE user_id IN (SELECT id FROM moved)
        )
        SELECT count(*)::int AS reassigned FROM moved
      `, [id, replacementRole]);
      reassigned = result.reassigned;
    }
    await client.query("DELETE FROM aipq.admin_roles WHERE id = $1", [id]);
    await appendAudit(client, actor, "users", "Role deleted", role.name,
      { role: id, reassigned, ...(reassigned ? { replacementRole } : {}) });
    return reply(200, { reassigned });
  }, { serialize: true });
}
