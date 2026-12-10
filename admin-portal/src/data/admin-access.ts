import "server-only";

import { cookies } from "next/headers";

export function isAdminToken(value: unknown): value is string {
  return typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
}

export function adminConfig() {
  const apiUrl = process.env.ADMIN_API_URL;
  const serviceToken = process.env.ADMIN_API_TOKEN;
  const railwayDomain = process.env.RAILWAY_PUBLIC_DOMAIN;
  const origin = process.env.ADMIN_ACCESS_ORIGIN || (railwayDomain ? `https://${railwayDomain}` : "http://localhost:3001");
  if (!apiUrl || !isAdminToken(serviceToken) || !URL.canParse(origin)) return null;

  const url = new URL(origin);
  const secure = url.protocol === "https:";
  const local = url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
    && !process.env.RAILWAY_ENVIRONMENT_ID;
  if ((!secure && !local) || url.username || url.password || url.pathname !== "/" || url.search || url.hash) return null;

  const previewSession = process.env.AIPQ_UI_PREVIEW_SESSION;
  const previewPort = process.env.AIPQ_UI_PREVIEW_PORT || "3002";
  const preview = process.env.NODE_ENV === "development" && process.env.AIPQ_UI_PREVIEW === "true"
    && local && /^\d{4,5}$/.test(previewPort) && url.origin === `http://127.0.0.1:${previewPort}` && /^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/.test(apiUrl)
    && isAdminToken(previewSession);

  return {
    apiUrl,
    serviceToken,
    origin: url.origin,
    host: url.host,
    cookie: secure ? "__Host-aipq-session" : "aipq-local-session",
    cookieOptions: { httpOnly: true, secure, sameSite: "lax" as const, path: "/" },
    previewSession: preview ? previewSession : undefined,
  };
}

export type AdminConfig = NonNullable<ReturnType<typeof adminConfig>>;

export function isAdminOrigin(request: Request, config: AdminConfig) {
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  const protocol = request.headers.get("x-forwarded-proto") ?? new URL(request.url).protocol.slice(0, -1);
  return request.headers.get("origin") === config.origin && host?.toLowerCase() === config.host
    && protocol === (config.cookieOptions.secure ? "https" : "http");
}

export async function sessionToken(config: AdminConfig) {
  if (config.previewSession) return config.previewSession;
  const token = (await cookies()).get(config.cookie)?.value;
  return isAdminToken(token) ? token : undefined;
}

export const privateHeaders = { "Cache-Control": "private, no-store" };

export function adminError(status: number, error: string) {
  return Response.json({ error }, { status, headers: privateHeaders });
}

export async function readCredentials(request: Request, limit = 4096) {
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") {
    return { error: adminError(415, "Use a JSON request.") };
  }
  const reader = request.body?.getReader();
  if (!reader) return { error: adminError(400, "Enter a valid request.") };
  const buffer = new Uint8Array(limit);
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) return { body: new TextDecoder("utf-8", { fatal: true }).decode(buffer.subarray(0, size)) };
      if (size + value.length > buffer.length) {
        await reader.cancel();
        return { error: adminError(413, "Request is too large.") };
      }
      buffer.set(value, size);
      size += value.length;
    }
  } catch {
    return { error: adminError(400, "Enter a valid request.") };
  } finally {
    reader.releaseLock();
  }
}
