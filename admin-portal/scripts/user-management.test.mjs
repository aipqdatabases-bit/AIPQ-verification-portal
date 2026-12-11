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
  backend = spawn(process.execPath, ["server.mjs"], { cwd: backendDirectory, env, stdio: ["ignore", "pipe", "inherit"], windowsHide: true });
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
  const login = async (email, secret = password, status = 201) => (await request("session", { method: "POST", body: { email, password: secret }, status })).token;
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
    staffToken = await login("staff@example.com");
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
  await t.test("records user and role changes without storing passwords in audit history", async () => {
    const audit = await db.query("SELECT event FROM aipq.admin_audit WHERE event->>'register' = 'users'");
    const actions = audit.rows.map(({ event }) => event.action);
    for (const action of ["Role created", "Role updated", "Role deleted", "User account created", "User account updated"]) assert.ok(actions.includes(action), action);
    assert.ok(!JSON.stringify(audit.rows).includes(password));
    const { rows } = await db.query("SELECT password_hash FROM aipq.admin_users");
    assert.ok(rows.every((user) => user.password_hash.startsWith("scrypt-v1.")));
  });
});
