import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

export const adminCookie = "__Host-aipq-admin";
export const adminSessionSeconds = 8 * 60 * 60;

export function validToken(value: string | null | undefined): value is string {
  return typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
}

export function matchesToken(expected: string | undefined, supplied: string | null) {
  return validToken(expected) && validToken(supplied)
    && timingSafeEqual(Buffer.from(expected, "hex"), Buffer.from(supplied, "hex"));
}

export function adminAccessConfig() {
  const key = process.env.ADMIN_ACCESS_TOKEN;
  const railwayDomain = process.env.RAILWAY_PUBLIC_DOMAIN;
  const address = process.env.ADMIN_ACCESS_ORIGIN || (railwayDomain && `https://${railwayDomain}`);
  if (!process.env.ADMIN_API_URL || !validToken(key) || key === process.env.ADMIN_API_TOKEN
    || !address || !URL.canParse(address)) return null;

  const url = new URL(address);
  if (url.protocol !== "https:" || url.username || url.password
    || url.pathname !== "/" || url.search || url.hash) return null;
  return { key, origin: url.origin, host: url.host };
}

type AccessConfig = NonNullable<ReturnType<typeof adminAccessConfig>>;

export function isAdminHttpsRequest(incoming: Headers, config: AccessConfig) {
  const host = incoming.get("x-forwarded-host") ?? incoming.get("host");
  return host?.toLowerCase() === config.host
    && incoming.get("x-forwarded-proto") === "https";
}

function signSession(config: AccessConfig, expires: string) {
  return createHmac("sha256", Buffer.from(config.key, "hex"))
    .update(`aipq-admin-session-v1\n${config.origin}\n${expires}`)
    .digest("base64url");
}

export function issueAdminSession(config: AccessConfig) {
  const expires = String(Math.floor(Date.now() / 1000) + adminSessionSeconds);
  return `${expires}.${signSession(config, expires)}`;
}

export function validAdminSession(config: AccessConfig, session: string | undefined) {
  const parts = session?.match(/^(\d{10,12})\.([A-Za-z0-9_-]{43})$/);
  if (!parts || Number(parts[1]) <= Math.floor(Date.now() / 1000)) return false;
  return timingSafeEqual(Buffer.from(signSession(config, parts[1])), Buffer.from(parts[2]));
}
