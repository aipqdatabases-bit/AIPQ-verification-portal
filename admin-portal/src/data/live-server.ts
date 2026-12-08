import "server-only";

import { timingSafeEqual } from "node:crypto";
import { headers } from "next/headers";
import type { LiveRegister, WorkspaceMode } from "@/domain/live";

function validToken(value: string | null | undefined): value is string {
  return typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
}

export async function getWorkspaceMode(): Promise<WorkspaceMode> {
  if (!process.env.ADMIN_API_URL) return "demo";
  const expected = process.env.ADMIN_GATEWAY_TOKEN;
  const supplied = (await headers()).get("x-aipq-admin-access");
  if (!validToken(expected) || !validToken(supplied)
    || !timingSafeEqual(Buffer.from(expected), Buffer.from(supplied))) return "locked";
  return "live";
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
