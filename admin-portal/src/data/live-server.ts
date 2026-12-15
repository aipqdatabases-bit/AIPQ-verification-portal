import "server-only";

import { cache } from "react";
import { redirect } from "next/navigation";
import type { AdminUser, LiveRegister } from "@/domain/live";
import { adminConfig, sessionToken, type AdminConfig } from "./admin-access";

export type Resource = LiveRegister | "overview" | "search" | "session" | "users" | "roles" | "manage" | "import" | "audit" | "dashboard";

export async function callAdminBackend(config: AdminConfig, resource: Resource | "recovery" | "password", options: {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  token?: string;
  body?: string;
  params?: URLSearchParams;
} = {}) {
  const headers = new Headers({ "X-AIPQ-Admin-Token": config.serviceToken });
  if (options.token) headers.set("X-AIPQ-Admin-Session", options.token);
  if (options.body !== undefined) headers.set("Content-Type", "application/json");

  try {
    const endpoint = new URL(`/api/admin/${resource}`, config.apiUrl);
    if (options.params) endpoint.search = options.params.toString();
    const response = await fetch(endpoint, {
      method: options.method,
      body: options.body,
      headers,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(resource === "import" ? 60_000 : (resource === "session" || resource === "users") && options.method === "POST" ? 16_000 : 10_000),
    });
    if (response.status !== 404 || resource !== "session") return response;
    await response.body?.cancel();
  } catch {
    // Keep backend connection details on the server.
  }
  return Response.json({ error: "Administration is temporarily unavailable." }, { status: 503 });
}

type Workspace = { mode: "demo" } | { mode: "live"; user: AdminUser } | { mode: "locked"; unavailable: boolean };

export const getWorkspace = cache(async (): Promise<Workspace> => {
  if (process.env.NODE_ENV === "development" && process.env.ADMIN_DEMO_MODE === "true" && !process.env.ADMIN_API_URL) {
    return { mode: "demo" };
  }
  const config = adminConfig();
  if (!config) return { mode: "locked", unavailable: true };
  const token = await sessionToken(config);
  if (!token) return { mode: "locked", unavailable: false };
  const response = await callAdminBackend(config, "session", { token });
  if (response.ok) {
    const { user } = await response.json() as { user: AdminUser };
    return { mode: "live", user };
  }
  await response.body?.cancel();
  return { mode: "locked", unavailable: response.status !== 401 };
});

export async function requireWorkspace() {
  const workspace = await getWorkspace();
  if (workspace.mode === "locked") redirect("/login");
  return workspace;
}

const readLiveCached = cache(async (resource: Exclude<Resource, "session">, query: string) => {
  const config = adminConfig();
  if (!config) return { status: 503, data: null };
  const token = await sessionToken(config);
  if (!token) return { status: 401, data: null };
  const params = query ? new URLSearchParams(query) : undefined;
  const response = await callAdminBackend(config, resource, { token, params });
  if (!response.ok) {
    await response.body?.cancel();
    return { status: response.status, data: null };
  }
  return { status: 200, data: await response.json() as unknown };
});

export async function readLive<T>(resource: Exclude<Resource, "session">, params?: URLSearchParams) {
  const result = await readLiveCached(resource, params?.toString() ?? "");
  return result as { status: number; data: T | null };
}
