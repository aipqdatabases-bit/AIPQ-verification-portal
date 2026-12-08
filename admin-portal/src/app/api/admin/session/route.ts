import { NextResponse } from "next/server";
import { adminAccessConfig, adminCookie, adminSessionSeconds, isAdminHttpsRequest, issueAdminSession, matchesToken } from "@/data/admin-access";

const headers = { "Cache-Control": "private, no-store" };

async function readAccessKey(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) return null;

  const bytes = new Uint8Array(64);
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) return size === bytes.length ? new TextDecoder("utf-8", { fatal: true }).decode(bytes) : null;
      if (size + value.length > bytes.length) {
        await reader.cancel();
        return null;
      }
      bytes.set(value, size);
      size += value.length;
    }
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

export async function POST(request: Request) {
  const config = adminAccessConfig();
  if (!config) return new NextResponse(null, { status: 404, headers });

  if (request.headers.get("origin") !== config.origin || !isAdminHttpsRequest(request.headers, config)
    || !matchesToken(config.key, await readAccessKey(request))) {
    return new NextResponse(null, { status: 403, headers });
  }

  const response = new NextResponse(null, { status: 204, headers });
  response.cookies.set(adminCookie, issueAdminSession(config), {
    httpOnly: true,
    secure: true,
    sameSite: "strict",
    path: "/",
    maxAge: adminSessionSeconds,
  });
  return response;
}
