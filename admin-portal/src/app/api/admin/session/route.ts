import { NextResponse } from "next/server";
import { adminConfig, adminError, isAdminOrigin, isAdminToken, privateHeaders, readCredentials, sessionToken } from "@/data/admin-access";
import { callAdminBackend } from "@/data/live-server";

export async function POST(request: Request) {
  const config = adminConfig();
  if (!config) return adminError(503, "Sign-in is temporarily unavailable.");
  if (!isAdminOrigin(request, config)) return adminError(403, "Open sign-in on the admin portal address.");

  const credentials = await readCredentials(request);
  if (credentials.error) return credentials.error;

  const upstream = await callAdminBackend(config, "session", { method: "POST", body: credentials.body });
  if (upstream.status === 202) {
    const { challenge, maskedEmail, expiresAt } = await upstream.json();
    if (!isAdminToken(challenge) || typeof maskedEmail !== "string" || !Number.isFinite(Date.parse(expiresAt))) {
      return adminError(503, "Sign-in is temporarily unavailable.");
    }
    return Response.json({ challenge, maskedEmail, expiresAt }, { status: 202, headers: privateHeaders });
  }
  if (upstream.status === 201) {
    const { token, maxAge } = await upstream.json() as { token: unknown; maxAge: number };
    if (!isAdminToken(token) || !Number.isSafeInteger(maxAge) || maxAge <= 0) {
      return adminError(503, "Sign-in is temporarily unavailable.");
    }
    const response = new NextResponse(null, { status: 204, headers: privateHeaders });
    response.cookies.set(config.cookie, token, { ...config.cookieOptions, maxAge });
    return response;
  }
  await upstream.body?.cancel();

  if (upstream.status === 401) return adminError(401, "Email or password is incorrect.");
  if (upstream.status === 422) return adminError(422, "That code is incorrect. Try again.");
  if (upstream.status === 410) return adminError(410, "This code is no longer valid. Sign in again to request a new one.");
  if (upstream.status === 429) {
    const seconds = Number(upstream.headers.get("Retry-After") ?? "900");
    return Response.json({ error: `Please wait ${seconds} seconds before trying again.` }, {
      status: 429,
      headers: { ...privateHeaders, "Retry-After": upstream.headers.get("Retry-After") ?? "900" },
    });
  }
  if (upstream.status === 400) return adminError(400, "Enter a valid sign-in request.");
  return adminError(503, "Sign-in is temporarily unavailable.");
}

export async function DELETE(request: Request) {
  const config = adminConfig();
  if (!config) return adminError(503, "Sign-out is temporarily unavailable.");
  if (!isAdminOrigin(request, config)) return adminError(403, "Open sign-out on the admin portal address.");

  const token = await sessionToken(config);
  if (token && !config.previewSession) {
    const upstream = await callAdminBackend(config, "session", { method: "DELETE", token });
    await upstream.body?.cancel();
    if (upstream.status !== 204) return adminError(503, "Sign-out is temporarily unavailable.");
  }
  const response = new NextResponse(null, { status: 204, headers: privateHeaders });
  response.cookies.set(config.cookie, "", { ...config.cookieOptions, maxAge: 0 });
  return response;
}
