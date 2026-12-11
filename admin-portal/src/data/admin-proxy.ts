import "server-only";

import { adminConfig, adminError, isAdminOrigin, privateHeaders, readCredentials, sessionToken } from "./admin-access";
import { callAdminBackend, type Resource } from "./live-server";

export async function proxyAdmin(request: Request, resource: Resource, method: "GET" | "POST" | "PATCH" | "DELETE", params?: URLSearchParams) {
  const config = adminConfig();
  if (!config) return adminError(503, "Administration is temporarily unavailable.");
  if (method !== "GET" && !isAdminOrigin(request, config)) return adminError(403, "Open the admin portal on its configured address.");
  const token = await sessionToken(config);
  if (!token) return adminError(401, "Sign in to continue.");
  let body;
  if (method !== "GET") {
    const payload = await readCredentials(request, resource === "import" ? 500_000 : resource === "manage" ? 100_000 : 4096);
    if (payload.error) return payload.error;
    body = payload.body;
  }
  const upstream = await callAdminBackend(config, resource, { method, token, body, params });
  const headers = new Headers(privateHeaders);
  const contentType = upstream.headers.get("Content-Type");
  if (!contentType?.startsWith("application/json") && !contentType?.startsWith("text/csv")) {
    await upstream.body?.cancel();
    return adminError(503, "Administration is temporarily unavailable.");
  }
  headers.set("Content-Type", contentType);
  const disposition = upstream.headers.get("Content-Disposition");
  if (disposition && contentType.startsWith("text/csv")) headers.set("Content-Disposition", disposition);
  headers.set("X-Content-Type-Options", "nosniff");
  return new Response(upstream.body, { status: upstream.status, headers });
}
