import { NextResponse } from "next/server";
import { adminConfig, adminError, isAdminOrigin, isAdminToken, privateHeaders, readCredentials, sessionToken } from "@/data/admin-access";
import { callAdminBackend } from "@/data/live-server";

export async function POST(request: Request) {
  const config = adminConfig();
  const unavailable = () => adminError(503, "Password settings are temporarily unavailable.");
  if (!config || config.previewSession) return unavailable();
  if (!isAdminOrigin(request, config)) return adminError(403, "Open the admin portal on its configured address.");
  const token = await sessionToken(config);
  if (!token) return adminError(401, "Your session expired. Sign in again.");
  const payload = await readCredentials(request);
  if (payload.error) return payload.error;
  const upstream = await callAdminBackend(config, "password", { method: "POST", token, body: payload.body });
  if (upstream.status === 204) return new Response(null, { status: 204, headers: privateHeaders });
  if (upstream.status === 201) {
    const { token: replacement, maxAge } = await upstream.json();
    if (!isAdminToken(replacement) || !Number.isSafeInteger(maxAge) || maxAge <= 0) return unavailable();
    const response = new NextResponse(null, { status: 204, headers: privateHeaders });
    response.cookies.set(config.cookie, replacement, { ...config.cookieOptions, maxAge });
    return response;
  }
  if ([400, 401, 409, 422, 429].includes(upstream.status)) {
    const { error } = await upstream.json();
    if (typeof error === "string") return adminError(upstream.status, error);
  } else await upstream.body?.cancel();
  return unavailable();
}
