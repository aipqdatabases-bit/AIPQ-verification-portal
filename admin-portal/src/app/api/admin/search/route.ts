import { readLive } from "@/data/live-server";
import type { SearchResult } from "@/domain/live";

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams.get("q") ?? "";
  const { data, status } = await readLive<{ results: SearchResult[] }>("search", new URLSearchParams({ q }));
  return Response.json(data ?? { error: "Register search is unavailable." }, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}
