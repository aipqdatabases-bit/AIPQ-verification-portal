import { createServer } from "node:http";
import "./env.mjs";
import { closeRegisterPool } from "./register.mjs";
import { verify } from "./verification.mjs";
import { authorizeAdmin, readAdminRoute } from "./admin-register.mjs";
import { createStaff, listUsers, sessionUser, signIn, signOut } from "./admin-accounts.mjs";

const maxBodyBytes = 4_096;

async function readBody(request) {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    bytes += chunk.length;
    if (bytes > maxBodyBytes) return undefined;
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
  response.end(JSON.stringify(body));
}

async function handleAdmin(request) {
  const url = new URL(request.url, "http://localhost");
  const sessionRoute = url.pathname === "/api/admin/session";
  const usersRoute = url.pathname === "/api/admin/users";
  const allowed = sessionRoute ? ["GET", "POST", "DELETE"] : usersRoute ? ["GET", "POST"] : ["GET"];
  const method = request.method;
  if (!allowed.includes(method)) {
    return { status: 405, body: { error: "Method not allowed." }, headers: { Allow: allowed.join(", ") } };
  }

  const token = request.headers["x-aipq-admin-session"];
  if (sessionRoute && method === "DELETE") return signOut(token);
  if (!(sessionRoute && method === "POST")) {
    const user = await sessionUser(token);
    if (!user) return { status: 401, body: { error: "Sign in to continue." } };
    if (sessionRoute) return { status: 200, body: { user } };
    if (!usersRoute) return readAdminRoute(url);
    if (user.role !== "admin") return { status: 403, body: { error: "Administrator access is required." } };
    if (method === "GET") return listUsers();
  }

  let body;
  try {
    body = await readBody(request);
  } catch {
    return { status: 400, body: { error: "Enter a valid request." } };
  }
  if (body === undefined) return { status: 413, body: { error: "Request is too large." }, headers: { Connection: "close" } };
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { status: 400, body: { error: "Enter a valid request." } };
  }
  return sessionRoute ? signIn(body) : createStaff(body);
}

const server = createServer({ requestTimeout: 15_000 }, async (request, response) => {
  if (request.url?.startsWith("/api/admin/")) {
    if (!authorizeAdmin(request.headers)) return send(response, 404, { error: "Unknown endpoint." });
    try {
      const result = await handleAdmin(request);
      if (!response.destroyed) return send(response, result.status, result.body, result.headers);
    } catch {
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
