import "server-only";

import { cookies, headers } from "next/headers";
import type { LiveRegister, WorkspaceMode } from "@/domain/live";
import { adminAccessConfig, adminCookie, isAdminHttpsRequest, matchesToken, validAdminSession, validToken } from "./admin-access";

export async function getWorkspaceMode(): Promise<WorkspaceMode> {
  if (!process.env.ADMIN_API_URL) return "demo";
  const incoming = await headers();
  if (matchesToken(process.env.ADMIN_GATEWAY_TOKEN, incoming.get("x-aipq-admin-access"))) return "live";

  const config = adminAccessConfig();
  if (!config || !isAdminHttpsRequest(incoming, config)) return "locked";
  return validAdminSession(config, (await cookies()).get(adminCookie)?.value) ? "live" : "locked";
}

export async function readLive<T>(resource: LiveRegister | "overview" | "search", params?: URLSearchParams) {
  if (await getWorkspaceMode() !== "live") return { status: 403, data: null };
  const token = process.env.ADMIN_API_TOKEN;
  if (!validToken(token)) return { status: 503, data: null };
  try {
    const endpoint = new URL(`/api/admin/${resource}`, process.env.ADMIN_API_URL);
    if (params) endpoint.search = params.toString();
    const response = await fetch(endpoint, {
      headers: { "X-AIPQ-Admin-Token": token },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) {
      await response.body?.cancel();
      return { status: response.status, data: null };
    }
    return { status: 200, data: await response.json() as T };
  } catch {
    return { status: 503, data: null };
  }
}
