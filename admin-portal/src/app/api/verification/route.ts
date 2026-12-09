import { adminError } from "@/data/admin-access";
import { getWorkspace } from "@/data/live-server";

const headers = { "Cache-Control": "no-store", Vary: "Accept" };

export async function POST(request: Request) {
  const workspace = await getWorkspace();
  if (workspace.mode === "locked") {
    return workspace.unavailable
      ? adminError(503, "Administration is temporarily unavailable.")
      : adminError(401, "Sign in to continue.");
  }
  const origin = process.env.VERIFICATION_PORTAL_URL || process.env.NEXT_PUBLIC_VERIFICATION_PORTAL_URL
    || (process.env.NODE_ENV === "development" ? "http://localhost:3000" : undefined);

  try {
    const endpoint = new URL("/api/verification", origin);
    if (endpoint.origin === new URL(request.url).origin) throw new Error("Verification upstream must be a separate service.");
    const pdf = request.headers.get("accept") === "application/pdf";
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: pdf ? "application/pdf" : "application/json" },
      body: request.body,
      // Node fetch requires duplex mode for streaming a request body.
      ...{ duplex: "half" as const },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(15_000)]),
    });

    const type = response.headers.get("content-type")?.split(";")[0];
    const allowedType = pdf && response.ok ? "application/pdf" : "application/json";
    if (type === allowedType && [200, 400, 413, 503].includes(response.status)) {
      const resultHeaders = new Headers({ ...headers, "Content-Type": type });
      const disposition = response.headers.get("content-disposition");
      if (type === "application/pdf" && disposition) resultHeaders.set("Content-Disposition", disposition);
      return new Response(response.body, { status: response.status, headers: resultHeaders });
    }
    await response.body?.cancel();
  } catch {
    // The portal URL and connection errors stay on the server.
  }
  return Response.json({ error: "Verification is temporarily unavailable." }, { status: 503, headers });
}
