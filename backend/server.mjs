import { createServer } from "node:http";
import "./env.mjs";
import { closeRegisterPool } from "./register.mjs";
import { verify } from "./verification.mjs";
import { authorizeAdmin, dashboardDetails, readAdminRoute } from "./admin-register.mjs";
import { changeStaffStatus, createStaff, deleteRole, listUsers, saveRole, sessionUser, signIn, signOut } from "./admin-accounts.mjs";
import { hasPermission } from "./admin-permissions.mjs";
import { accountPassword, recoverPassword } from "./admin-recovery.mjs";
import { InputError, readAudit } from "./admin-data.mjs";
import { importRegisterBatch, readEditor, writeRegister } from "./admin-workflows.mjs";

const maxBodyBytes = 4_096;

async function readBody(request, limit = maxBodyBytes) {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    bytes += chunk.length;
    if (bytes > limit) return undefined;
    chunks.push(chunk);
  }

  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    return null;
  }
}

function send(response, status, body, headers) {
  response.writeHead(status, {
    "Cache-Control": "no-store",
    "Content-Type": "application/json; charset=utf-8",
    ...headers,
  });
  response.end(typeof body === "string" ? body : JSON.stringify(body));
}

const adminOnly = { audit: ["GET"], dashboard: ["GET"], users: ["GET", "POST", "PATCH"], roles: ["POST", "PATCH", "DELETE"], manage: ["GET", "POST"], import: ["POST"] };
const operationPermissions = { audit: "audit.read", dashboard: "dashboard.read", users: "users.manage", roles: "users.manage", import: "import.run" };
const forbidden = () => ({ status: 403, body: { error: "Your role does not allow this operation." } });

async function handleAdmin(request) {
  const url = new URL(request.url, "http://localhost");
  const resource = url.pathname.slice("/api/admin/".length);
  const sessionRoute = resource === "session";
  const recoveryRoute = resource === "recovery";
  const passwordRoute = resource === "password";
  const privileged = Object.hasOwn(adminOnly, resource);
  const allowed = recoveryRoute || passwordRoute ? ["POST"] : sessionRoute ? ["GET", "POST", "DELETE"] : privileged ? adminOnly[resource] : ["GET"];
  const method = request.method;
  if (!allowed.includes(method)) {
    return { status: 405, body: { error: "Method not allowed." }, headers: { Allow: allowed.join(", ") } };
  }

  const token = request.headers["x-aipq-admin-session"];
  if (sessionRoute && method === "DELETE") return signOut(token);
  let user;
  if (!recoveryRoute && !(sessionRoute && method === "POST")) {
    user = await sessionUser(token);
    if (!user) return { status: 401, body: { error: "Sign in to continue." } };
    if (sessionRoute) return { status: 200, body: { user } };
    if (!privileged && !passwordRoute) return readAdminRoute(url, user);
    if (!passwordRoute && resource !== "manage" && !hasPermission(user, operationPermissions[resource])) return forbidden();
    if (resource === "roles" && method !== "PATCH" && user.role !== "admin") return forbidden();
    if (method === "GET") {
      if (resource === "users") return listUsers();
      if (resource === "audit") return readAudit(url);
      if (resource === "dashboard") return dashboardDetails(url);
      if (!hasPermission(user, `${url.searchParams.get("register")}.manage`)) return forbidden();
      return readEditor(url);
    }
  }

  let body;
  try {
    body = await readBody(request, resource === "import" ? 500_000 : resource === "manage" ? 100_000 : maxBodyBytes);
  } catch {
    return { status: 400, body: { error: "Enter a valid request." } };
  }
  if (body === undefined) return { status: 413, body: { error: "Request is too large." }, headers: { Connection: "close" } };
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { status: 400, body: { error: "Enter a valid request." } };
  }
  if (sessionRoute) return signIn(body);
  if (recoveryRoute) return recoverPassword(body);
  if (passwordRoute) return accountPassword(token, body);
  if (resource === "manage") {
    if (!hasPermission(user, `${body.register}.manage`)) return forbidden();
    return writeRegister(body, user.email);
  }
  if (resource === "import") {
    if (!hasPermission(user, `${body.register ?? "certificates"}.manage`)) return forbidden();
    return importRegisterBatch(body, user.email);
  }
  if (resource === "roles") {
    return method === "DELETE" ? deleteRole(body, user.email) : saveRole(body, user.email, method === "PATCH");
  }
  return method === "PATCH" ? changeStaffStatus(body, user.email) : createStaff(body, user.email);
}

const server = createServer({ requestTimeout: 15_000 }, async (request, response) => {
  if (request.url?.startsWith("/api/admin/")) {
    if (!authorizeAdmin(request.headers)) return send(response, 404, { error: "Unknown endpoint." });
    try {
      const result = await handleAdmin(request);
      if (!response.destroyed) return send(response, result.status, result.body, result.headers);
    } catch (error) {
      if (error instanceof InputError) {
        if (!response.destroyed) return send(response, error.status, { error: error.message });
        return;
      }
      console.error("Admin backend request failed.");
      if (!response.destroyed) return send(response, 503, { error: "Administration is temporarily unavailable." });
    }
    return;
  }
  if (request.url !== "/api/verification") {
    return send(response, 404, { error: "Unknown endpoint." });
  }
  if (request.method !== "POST") {
    response.setHeader("Allow", "POST");
    return send(response, 405, { error: "Use POST to verify a record." });
  }

  let body;
  try {
    body = await readBody(request);
  } catch {
    if (!response.destroyed) send(response, 400, { error: "Enter a valid search request." });
    return;
  }

  if (body === undefined) {
    response.setHeader("Connection", "close");
    return send(response, 413, { error: "Search request is too large." });
  }

  const result = await verify(body);
  if (!response.destroyed) send(response, result.status, result.body);
});

const host = process.env.HOST ?? (process.env.RAILWAY_ENVIRONMENT_ID ? "::" : "127.0.0.1");
const port = Number(process.env.PORT ?? 4000);
server.listen(port, host, () => {
  console.log(`Verification backend listening on port ${server.address().port}.`);
});

function stop() {
  server.close(() => {
    closeRegisterPool().catch(() => {
      console.error("Could not close the verification database pool.");
      process.exitCode = 1;
    });
  });
}

process.once("SIGTERM", stop);
process.once("SIGINT", stop);
