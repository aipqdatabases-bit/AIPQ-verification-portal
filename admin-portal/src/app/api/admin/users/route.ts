import { adminConfig, adminError, isAdminOrigin, privateHeaders, readCredentials, sessionToken } from "@/data/admin-access";
import { callAdminBackend } from "@/data/live-server";

export async function POST(request: Request) {
  const config = adminConfig();
  if (!config) return adminError(503, "Account management is temporarily unavailable.");
  if (!isAdminOrigin(request, config)) return adminError(403, "Open account management on the admin portal address.");
  const token = await sessionToken(config);
  if (!token) return adminError(401, "Sign in to continue.");

  const credentials = await readCredentials(request);
  if (credentials.error) return credentials.error;

  const upstream = await callAdminBackend(config, "users", { method: "POST", token, body: credentials.body });
  if ([201, 400, 401, 403, 409].includes(upstream.status)) {
    return new Response(upstream.body, {
      status: upstream.status,
      headers: { ...privateHeaders, "Content-Type": "application/json; charset=utf-8" },
    });
  }
  await upstream.body?.cancel();
  return adminError(503, "Account management is temporarily unavailable.");
}
