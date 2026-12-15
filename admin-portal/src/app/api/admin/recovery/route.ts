import { isIP } from "node:net";
import { NextRequest, NextResponse } from "next/server";
import { adminConfig, adminError, isAdminOrigin, isAdminToken, privateHeaders, readCredentials } from "@/data/admin-access";
import { callAdminBackend } from "@/data/live-server";

export async function POST(request: NextRequest) {
  const config = adminConfig();
  const unavailable = () => adminError(503, "Password recovery is temporarily unavailable.");
  if (!config) return unavailable();
  if (!isAdminOrigin(request, config)) return adminError(403, "Open recovery on the admin portal.");
  const input = await readCredentials(request);
  if (input.error) return input.error;
  const invalid = () => adminError(400, "Check your recovery details.");
  let data;
  try {
    data = JSON.parse(input.body);
  } catch {
    return invalid();
  }
  const cookie = config.cookie + "-recovery";
  const action = data?.action;
  // Railway supplies X-Real-IP. Never accept an IP or reset grant from browser JSON.
  const source = request.headers.get("x-real-ip") ?? "";
  const ip = isIP(source) ? source : "unknown";
  let body;
  if (action === "request") body = { action, email: data.email, ip };
  else if (action === "verify") body = { action, challenge: data.challenge, code: data.code };
  else if (action === "reset") body = {
    action, challenge: data.challenge, password: data.password, confirmation: data.confirmation,
    grant: request.cookies.get(cookie)?.value,
  };
  else return invalid();

  const upstream = await callAdminBackend(config, "recovery", { method: "POST", body: JSON.stringify(body) });
  if (action === "request" && upstream.status === 422) {
    const result = await upstream.json();
    if (result.code !== "NO_ACTIVE_ACCOUNT") return unavailable();
    return Response.json({ code: "NO_ACTIVE_ACCOUNT" }, { status: 422, headers: privateHeaders });
  }
  if (action === "request" && upstream.status === 202) {
    const { challenge, maskedEmail, expiresAt } = await upstream.json();
    if (!isAdminToken(challenge) || typeof maskedEmail !== "string" || !Number.isFinite(Date.parse(expiresAt))) return unavailable();
    return Response.json({ challenge, maskedEmail, expiresAt }, { status: 202, headers: privateHeaders });
  }
  const options = { ...config.cookieOptions, sameSite: "strict" as const };
  if (action === "verify" && upstream.status === 200) {
    const { grant } = await upstream.json();
    if (!isAdminToken(grant)) return unavailable();
    const response = new NextResponse(null, { status: 204, headers: privateHeaders });
    response.cookies.set(cookie, grant, { ...options, maxAge: 300 });
    return response;
  }
  await upstream.body?.cancel();
  if (action === "reset" && upstream.status === 204) {
    const response = new NextResponse(null, { status: 204, headers: privateHeaders });
    response.cookies.set(cookie, "", { ...options, maxAge: 0 });
    return response;
  }
  if (upstream.status === 429) {
    const seconds = upstream.headers.get("Retry-After") ?? "60";
    return Response.json({ error: `Please wait ${seconds} seconds before requesting another code.` },
      { status: 429, headers: { ...privateHeaders, "Retry-After": seconds } });
  }
  if (upstream.status === 410) return adminError(410, "This recovery attempt has expired. Request a new code.");
  if (upstream.status === 422) return adminError(422, "That code is incorrect. Try again.");
  if (upstream.status === 409) return adminError(409, "Choose a password different from your current one.");
  if (upstream.status === 400) return action === "request" ? adminError(400, "Enter a valid email address.") : invalid();
  return unavailable();
}
