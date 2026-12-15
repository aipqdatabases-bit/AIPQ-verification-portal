import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";

const run = promisify(execFile);
const backendDirectory = fileURLToPath(new URL("../../backend/", import.meta.url));
const adminEmail = "aipqdatabases@gmail.com";

test("user management persists roles and enforces access through the HTTP API", { timeout: 180_000 }, async (t) => {
  const db = await PGlite.create();
  const socket = new PGLiteSocketServer({ db, host: "127.0.0.1", port: 0, maxConnections: 8 });
  let backend;
  let started = false;
  t.after(async () => {
    if (backend && backend.exitCode === null) {
      const closed = once(backend, "close");
      backend.kill();
      await closed;
    }
    if (started) await socket.stop();
    await db.close();
  });
  await socket.start();
  started = true;
  const serviceToken = randomBytes(32).toString("hex");
  const password = randomBytes(24).toString("hex");
  const env = { ...process.env, DATABASE_URL: `postgresql://postgres@${socket.getServerConn()}/postgres?sslmode=disable`,
    ADMIN_API_TOKEN: serviceToken, ADMIN_BOOTSTRAP_PASSWORD: password, HOST: "127.0.0.1", PORT: "0" };
  const migrated = await run(process.execPath, ["db/migrate.mjs"], { cwd: backendDirectory, env, timeout: 45_000, windowsHide: true });
  assert.match(migrated.stdout, /008_user_roles.sql/);
  assert.match((await run(process.execPath, ["db/migrate.mjs"], { cwd: backendDirectory, env, timeout: 45_000, windowsHide: true })).stdout, /No pending migrations/);
  backend = spawn(process.execPath, ["--import", "./tests/mock-mail.mjs", "server.mjs"], { cwd: backendDirectory, env, stdio: ["ignore", "pipe", "inherit", "ipc"], windowsHide: true });
  const mail = new Map();
  const recoveryMail = new Map();
  const welcomeMail = [];
  backend.on("message", ({ email, code, purpose }) => {
    if (purpose === "welcome") welcomeMail.push(email);
    else if (purpose) recoveryMail.set(email, { purpose, code });
    else mail.set(email, code);
  });
  let port;
  for await (const chunk of backend.stdout.iterator({ destroyOnReturn: false })) {
    port = chunk.toString().match(/listening on port (\d+)/)?.[1];
    if (port) break;
  }
  assert.ok(port, "Backend starts after migration");
  backend.stdout.resume();
  async function request(resource, { token, method = "GET", body, status = 200 } = {}) {
    const response = await fetch(`http://127.0.0.1:${port}/api/admin/${resource}`, {
      method, headers: { "X-AIPQ-Admin-Token": serviceToken, ...(token ? { "X-AIPQ-Admin-Session": token } : {}), "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(30_000),
    });
    const text = await response.text();
    assert.equal(response.status, status, `${method} ${resource}: ${text}`);
    return text && response.headers.get("content-type")?.includes("application/json") ? JSON.parse(text) : text;
  }
  const post = (body, status) => request("session", { method: "POST", body, status });
  const login = async (email, secret = password, status = 201) => {
    if (status !== 201 || mail.has(email)) return (await post({ email, password: secret }, status)).token;
    const { challenge } = await post({ email, password: secret }, 202);
    return (await post({ action: "verify", challenge, code: mail.get(email) }, 201)).token;
  };
  const token = await login(adminEmail);
  const create = (body, status = 201) => request("users", { token, method: "POST", body: { password, ...body }, status });
  const patch = (body, status = 200) => request("users", { token, method: "PATCH", body, status });
  const roleRequest = (body, status = 201) => request("roles", { token, method: "POST", body, status });
  let staffToken;
  let customRole;
  let customToken;

  await t.test("keeps predefined roles, validates accounts and rejects duplicate email", async () => {
    const data = await request("users", { token });
    assert.deepEqual(data.roles.map((role) => role.id).sort(), ["admin", "staff"]);
    assert.equal(data.users[0].protected, true);
    assert.equal(data.users[0].active, true);
    await create({ email: "bad", role: "staff" }, 400);
    await create({ email: "bad@example.com", password: "short" }, 400);
    await create({ email: "bad@example.com", role: "missing" }, 400);
    const created = await create({ email: "Staff@Example.com" });
    assert.deepEqual(created.user, { email: "staff@example.com", role: "staff" });
    await create({ email: "STAFF@example.com" }, 409);
    const email = "staff@example.com";
    await post({ email, password: "wrong-password-value" }, 401);
    assert.equal(mail.has(email), false);
    const pending = await post({ email, password }, 202);
    assert.equal(pending.maskedEmail, "s***@example.com");
    assert.equal(pending.token, undefined);
    await request("session", { token: pending.challenge, status: 401 });
    const old = { action: "verify", challenge: pending.challenge, code: mail.get(email) };
    await post({ ...old, action: "resend" }, 429);
    await db.exec("UPDATE aipq.admin_email_verifications SET created_at = now() - interval '61 seconds'");
    const { challenge } = await post({ ...old, action: "resend" }, 202);
    await post(old, 410);
    const valid = { action: "verify", challenge, code: mail.get(email) };
    await post({ ...valid, code: valid.code === "000000" ? "000001" : "000000" }, 422);
    staffToken = (await post(valid, 201)).token;
    await post(valid, 410);
  });
  await t.test("keeps Staff read-only and blocks unauthenticated writes", async () => {
    await request("users", { status: 401 });
    for (const resource of ["overview", "certificates", "centres", "memberships", "programmes"]) await request(resource, { token: staffToken });
    for (const resource of ["users", "audit", "dashboard", "manage?register=certificates", "certificates?export=1"]) await request(resource, { token: staffToken, status: 403 });
    await request("roles", { token: staffToken, method: "POST", body: { name: "Escalation", permissions: ["users.manage"] }, status: 403 });
    await request("manage", { token: staffToken, method: "POST", body: { register: "programmes", action: "create" }, status: 403 });
  });
  await t.test("validates and persists custom permissions with unique names", async () => {
    await roleRequest({ name: "Invalid", permissions: ["unknown"] }, 400);
    await roleRequest({ name: "Invalid", permissions: ["import.run"] }, 400);
    await roleRequest({ name: " Staff ", permissions: [] }, 409);
    customRole = (await roleRequest({ name: "Programme editor", description: "Maintain programme records.", permissions: ["programmes.manage"] })).role;
    assert.equal(customRole.builtin, false);
    await roleRequest({ name: "programme EDITOR", permissions: [] }, 409);
    await create({ email: "editor@example.com", role: customRole.id });
    customToken = await login("editor@example.com");
    const session = await request("session", { token: customToken });
    assert.deepEqual(session.user.permissions, ["programmes.manage"]);
    assert.equal(session.user.roleName, "Programme editor");
  });
  await t.test("allows only the custom role's selected operations", async () => {
    await request("manage?register=programmes", { token: customToken });
    await request("manage?register=certificates", { token: customToken, status: 403 });
    await request("users", { token: customToken, status: 403 });
    await request("manage", { token: customToken, method: "POST", status: 201, body: { register: "programmes", action: "create", code: "ROLETEST", name: "Role test programme", level: "Level 3", subjects: [{ code: "S1", name: "Subject", credits: 5 }], grades: ["Pass"] } });
    const record = await request("programmes?reference=ROLETEST", { token: staffToken });
    assert.equal(record.record.name, "Role test programme");
    await request("manage", { token: customToken, method: "POST", body: { register: "centres", action: "delete" }, status: 403 });
  });
  await t.test("assigns roles, revokes old sessions and prevents stale overwrites", async () => {
    await patch({ email: "staff@example.com", role: customRole.id, expected: { role: "staff", active: true } });
    await request("session", { token: staffToken, status: 401 });
    staffToken = await login("staff@example.com");
    assert.equal((await request("session", { token: staffToken })).user.role, customRole.id);
    await patch({ email: "staff@example.com", role: "staff", expected: { role: "staff", active: true } }, 409);
    await patch({ email: adminEmail, active: false }, 409);
    await patch({ email: adminEmail, role: "staff" }, 409);
  });
  await t.test("editing custom roles revokes sessions and enforces new permission limits", async () => {
    const edited = await request("roles", { token, method: "PATCH", body: { ...customRole, permissions: ["centres.manage", "import.run"], expected: customRole } });
    await request("session", { token: customToken, status: 401 });
    customToken = await login("editor@example.com");
    await request("manage?register=programmes", { token: customToken, status: 403 });
    await request("manage?register=centres", { token: customToken });
    await request("centres?export=1", { token: customToken });
    await request("certificates?export=1", { token: customToken, status: 403 });
    await request("import", { token: customToken, method: "POST", body: { register: "certificates", action: "preview", rows: [] }, status: 403 });
    // The permitted register reaches input validation; another register cannot.
    await request("import", { token: customToken, method: "POST", body: { register: "centres", action: "preview", rows: [] }, status: 400 });
    await request("roles", { token, method: "PATCH", body: { ...customRole, expected: customRole }, status: 409 });
    customRole = edited.role;
    await request("roles", { token, method: "PATCH", body: { id: "admin", name: "Changed", permissions: [] }, status: 409 });
  });
  await t.test("deactivation and credential changes invalidate sessions", async () => {
    await patch({ email: "editor@example.com", active: false });
    await request("session", { token: customToken, status: 401 });
    await login("editor@example.com", password, 401);
    await patch({ email: "editor@example.com", active: true });
    customToken = await login("editor@example.com");
    const replacement = randomBytes(24).toString("hex");
    await patch({ email: "editor@example.com", newEmail: "updated@example.com", password: replacement });
    await request("session", { token: customToken, status: 401 });
    await login("editor@example.com", password, 401);
    await login("updated@example.com", password, 401);
    await db.exec("UPDATE aipq.admin_email_verifications SET created_at = now() - interval '61 seconds' WHERE email = 'editor@example.com'");
    customToken = await login("updated@example.com", replacement);
    await patch({ email: "updated@example.com", newEmail: "staff@example.com" }, 409);
  });
  await t.test("supports delegated account management and protects the current user", async () => {
    const manager = (await roleRequest({ name: "User manager", permissions: ["users.manage"] })).role;
    await create({ email: "manager@example.com", role: manager.id });
    const managerToken = await login("manager@example.com");
    await request("users", { token: managerToken });
    await request("users", { token: managerToken, method: "PATCH", body: { email: "manager@example.com", active: false }, status: 409 });
    await request("roles", { token: managerToken, method: "PATCH", body: { ...manager, expected: manager, permissions: [] }, status: 409 });
    await request("roles", { token: managerToken, method: "POST", body: { name: "Delegated role", permissions: [] }, status: 403 });
    await request("roles", { token: managerToken, method: "DELETE", body: { id: customRole.id, replacementRole: "staff" }, status: 403 });
    await request("users", { token: managerToken, method: "POST", body: { email: "second.admin@example.com", password, role: "admin" }, status: 201 });
    const secondAdmin = await login("second.admin@example.com");
    await request("audit", { token: secondAdmin });
    await patch({ email: "second.admin@example.com", role: "staff" });
    await request("session", { token: secondAdmin, status: 401 });
  });
  await t.test("protects default roles and moves assigned users before deleting a custom role", async () => {
    const remove = (body, status = 200) => request("roles", { token, method: "DELETE", body, status });
    await remove({ id: "admin", replacementRole: "staff" }, 409);
    await remove({ id: "staff", replacementRole: "admin" }, 409);
    await patch({ email: "staff@example.com", active: false });
    await remove({ id: customRole.id }, 400);
    await remove({ id: customRole.id, replacementRole: customRole.id }, 400);
    await remove({ id: customRole.id, replacementRole: "missing" }, 400);
    assert.equal((await request("session", { token: customToken })).user.role, customRole.id);
    assert.equal((await remove({ id: customRole.id, replacementRole: "staff" })).reassigned, 2);
    await request("session", { token: customToken, status: 401 });
    const { roles, users } = await request("users", { token });
    assert.ok(roles.every((role) => role.id !== customRole.id));
    assert.equal(users.find((user) => user.email === "updated@example.com").role, "staff");
    const inactive = users.find((user) => user.email === "staff@example.com");
    assert.equal(inactive.role, "staff");
    assert.equal(inactive.active, false);
    const unused = (await roleRequest({ name: "Unused role", permissions: [] })).role;
    assert.equal((await remove({ id: unused.id })).reassigned, 0);
  });
  await t.test("expires challenges, limits guesses and sends, and fails closed on mail errors", async () => {
    const email = "limits@example.com";
    await create({ email });
    const begin = () => post({ email, password }, 202);
    const advance = () => db.exec("UPDATE aipq.admin_email_verifications SET created_at = created_at - interval '61 seconds' WHERE email = 'limits@example.com'");
    const first = await begin();
    const wrong = mail.get(email) === "123456" ? "654321" : "123456";
    for (let i = 1; i <= 5; i++) {
      await post({ action: "verify", challenge: first.challenge, code: wrong }, i === 5 ? 410 : 422);
    }
    const verify = challenge => post({ action: "verify", challenge, code: mail.get(email) }, 410);
    await verify(first.challenge);
    await advance();
    const second = await begin();
    await db.exec("UPDATE aipq.admin_email_verifications SET expires_at = now() WHERE email = 'limits@example.com'");
    await verify(second.challenge);
    await advance();
    const third = await begin();
    await patch({ email, active: false });
    await patch({ email, active: true });
    await verify(third.challenge);
    await advance();
    const fourth = await begin();
    await patch({ email, password });
    await verify(fourth.challenge);
    await advance();
    await begin();
    await advance();
    await post({ email, password }, 429);
    await create({ email: "bounce@example.com" });
    await post({ email: "bounce@example.com", password }, 503);
    const { rows } = await db.query("SELECT last_sign_in, email_verified_at FROM aipq.admin_users WHERE email IN ('limits@example.com','bounce@example.com')");
    assert.ok(rows.every(user => !user.last_sign_in && !user.email_verified_at));
  });
  await t.test("legacy accounts keep access until their email changes", async () => {
    const email = "legacy@example.com";
    await create({ email });
    await db.query("UPDATE aipq.admin_users SET legacy_email_access = true, last_sign_in = now() WHERE email = $1", [email]);
    await post({ email, password }, 201);
    assert.equal(mail.has(email), false);
    await patch({ email, newEmail: "changed@example.com" });
    await post({ email: "changed@example.com", password }, 202);
  });
  const recover = (body, status) => request("recovery", { method: "POST", body, status });
  const startReset = (email, status = 202) => recover({ action: "request", email }, status);
  const verifyReset = (challenge, code, status = 200) => recover({ action: "verify", challenge, code }, status);
  async function readRecoveryMail(email, purpose = "reset") {
    for (let i = 0; i < 100 && recoveryMail.get(email)?.purpose !== purpose; i++) {
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    assert.equal(recoveryMail.get(email)?.purpose, purpose);
    return recoveryMail.get(email).code;
  }
  await t.test("recovery is separate from sign-in and revokes sessions and grants", async () => {
    const email = "recover@example.com";
    await create({ email });
    const oldToken = await login(email);
    const { challenge } = await startReset(email);
    const code = await readRecoveryMail(email);
    await startReset(email, 429);
    await post({ action: "verify", challenge, code }, 410);
    const { grant } = await verifyReset(challenge, code);
    await verifyReset(challenge, code, 410);
    await request("session", { token: grant, status: 401 });
    const reset = { action: "reset", challenge, grant, password, confirmation: password };
    await recover(reset, 409);
    await recover({ ...reset, confirmation: "wrong" }, 400);
    const replacement = randomBytes(20).toString("hex");
    const valid = { ...reset, password: replacement, confirmation: replacement };
    await recover({ ...valid, grant: randomBytes(32).toString("hex") }, 410);
    await recover(valid, 204);
    await recover(valid, 410);
    await readRecoveryMail(email, "changed");
    await request("session", { token: oldToken, status: 401 });
    await post({ email, password }, 401);
    await post({ email, password: replacement }, 201);
  });
  await t.test("unknown and disabled accounts receive no recovery challenge or email", async () => {
    for (const email of ["unknown@example.com", "staff@example.com"]) {
      assert.deepEqual(await startReset(email, 422), { code: "NO_ACTIVE_ACCOUNT" });
      await startReset(email, 429);
      assert.equal(recoveryMail.has(email), false);
    }
    const { rows } = await db.query("SELECT count(*)::int AS usable FROM aipq.admin_password_recovery WHERE user_id IS NULL AND consumed_at IS NULL");
    assert.equal(rows[0].usable, 0);
  });
  await t.test("an active account with failed delivery still limits guesses", async () => {
    const pending = await startReset("bounce@example.com");
    assert.deepEqual(Object.keys(pending).sort(), ["challenge", "expiresAt", "maskedEmail"]);
    for (let i = 1; i <= 5; i++) await verifyReset(pending.challenge, "000000", i === 5 ? 410 : 422);
  });
  await t.test("invalidates previous codes on resend, expires grants and verifies pending accounts", async () => {
    const email = "pending@example.com";
    await create({ email });
    const initial = await post({ email, password }, 202);
    await verifyReset(initial.challenge, mail.get(email), 410);
    const advance = () => db.exec("UPDATE aipq.admin_password_recovery SET created_at = created_at - interval '61 seconds'");
    const first = await startReset(email);
    const code = await readRecoveryMail(email);
    recoveryMail.delete(email);
    await advance();
    const second = await startReset(email);
    await verifyReset(first.challenge, code, 410);
    const { grant } = await verifyReset(second.challenge, await readRecoveryMail(email));
    await db.exec("UPDATE aipq.admin_password_recovery SET expires_at = now()");
    const replacement = randomBytes(20).toString("hex");
    const reset = { action: "reset", password: replacement, confirmation: replacement };
    await recover({ ...reset, challenge: second.challenge, grant }, 410);
    await advance();
    recoveryMail.delete(email);
    const { challenge } = await startReset(email);
    const verified = await verifyReset(challenge, await readRecoveryMail(email));
    await recover({ ...reset, challenge, grant: verified.grant }, 204);
    await post({ action: "verify", challenge: initial.challenge, code: mail.get(email) }, 410);
    await post({ email, password: replacement }, 201);
  });
  await t.test("account edits invalidate grants and IP limits apply across different addresses", async () => {
    const email = "edited@example.com";
    await create({ email });
    const { challenge } = await startReset(email);
    const { grant } = await verifyReset(challenge, await readRecoveryMail(email));
    await patch({ email, active: false });
    await patch({ email, active: true });
    const secret = randomBytes(20).toString("hex");
    await recover({ action: "reset", challenge, grant, password: secret, confirmation: secret }, 410);
    const ip = "192.0.2.1";
    for (let i = 0; i <= 20; i++) {
      await recover({ action: "request", email: `unknown-${i}@example.com`, ip }, i === 20 ? 429 : 422);
    }
  });
  await t.test("optional prompt is limited to the first sign-in and password changes rotate sessions", async () => {
    const email = "optional@example.com";
    const session = async token => (await request("session", { token })).user;
    const change = (token, body, status) => request("password", { token, method: "POST", body, status });
    assert.equal((await session(token)).promptPasswordChange, false);
    await create({ email });
    const first = await login(email);
    assert.equal((await session(first)).promptPasswordChange, true);
    await change(undefined, { action: "dismiss" }, 401);
    await change(first, { action: "dismiss" }, 204);
    assert.equal((await session(first)).promptPasswordChange, false);
    const second = await login(email);
    assert.equal((await session(second)).promptPasswordChange, false);
    const next = randomBytes(22).toString("hex");
    const body = { action: "change", currentPassword: password, password: next, confirmation: next, email: adminEmail };
    await change(undefined, body, 401);
    await change(first, { ...body, currentPassword: next }, 422);
    await change(first, { ...body, password, confirmation: password }, 409);
    await change(first, { ...body, confirmation: "mismatch" }, 400);
    await change(first, { ...body, password: "short", confirmation: "short" }, 400);
    const { challenge } = await startReset(email);
    const { grant } = await verifyReset(challenge, await readRecoveryMail(email));
    const fresh = await change(first, body, 201);
    assert.notEqual(fresh.token, first);
    assert.equal((await session(fresh.token)).email, email);
    assert.equal((await session(fresh.token)).promptPasswordChange, false);
    await readRecoveryMail(email, "changed");
    await request("session", { token: first, status: 401 });
    await request("session", { token: second, status: 401 });
    await recover({ action: "reset", challenge, grant, password, confirmation: password }, 410);
    await post({ email, password }, 401);
    await post({ email, password: next }, 201);
    assert.equal((await session(token)).email, adminEmail);
    for (let i = 0; i < 6; i++) await change(fresh.token, { ...body, currentPassword: "wrong" }, i === 5 ? 429 : 422);
  });
  await t.test("emails generated credentials only on opted-in successful creation", async () => {
    const generated = "Abcde2345!Abcde6789&";
    const email = "welcome@example.com";
    const body = { email, password: generated, sendLogin: true };
    await create({ ...body, password: "a manual passphrase" }, 400);
    await create({ ...body, email: "no-welcome@example.com", sendLogin: false });
    assert.deepEqual(welcomeMail, []);
    const result = await create({ ...body, email: email.toUpperCase() });
    assert.deepEqual(result, { user: { email, role: "staff" }, delivery: "accepted" });
    await create(body, 409);
    assert.deepEqual(welcomeMail, [email]);
    const failed = await create({ ...body, email: "failed-welcome@example.com" });
    assert.equal(failed.delivery, "unconfirmed");
    await create({ ...body, email: "failed-welcome@example.com" }, 409);
    assert.deepEqual(welcomeMail, [email, "failed-welcome@example.com"]);
    await post({ email, password: generated }, 202);
    const audit = await db.query("SELECT event FROM aipq.admin_audit WHERE event->>'target' = $1", [email]);
    assert.ok(!JSON.stringify(audit.rows).includes(generated));
  });
  await t.test("records user and role changes without storing passwords in audit history", async () => {
    const audit = await db.query("SELECT event FROM aipq.admin_audit WHERE event->>'register' = 'users'");
    const actions = audit.rows.map(({ event }) => event.action);
    for (const action of ["Password reset requested", "Recovery code verified", "Password reset completed", "Password change notification sent"]) assert.ok(actions.includes(action), action);
    for (const action of ["Email verified", "Incorrect verification code", "Verification delivery failed"]) assert.ok(actions.includes(action), action);
    for (const action of ["Role created", "Role updated", "Role deleted", "User account created", "User account updated"]) assert.ok(actions.includes(action), action);
    assert.ok(!JSON.stringify(audit.rows).includes(password));
    const { rows } = await db.query("SELECT password_hash FROM aipq.admin_users");
    assert.ok(rows.every((user) => user.password_hash.startsWith("scrypt-v1.")));
  });
});
