import { adminError } from "@/data/admin-access";
import { proxyAdmin } from "@/data/admin-proxy";

type Context = { params: Promise<{ operation: string }> };

export async function GET(request: Request, { params }: Context) {
  const { operation } = await params;
  const query = new URL(request.url).searchParams;
  if (operation === "audit") return proxyAdmin(request, "audit", "GET", query);
  const register = query.get("register");
  if (operation === "export" && (register === "certificates" || register === "centres" || register === "memberships")) {
    query.set("export", "1");
    return proxyAdmin(request, register, "GET", query);
  }
  return adminError(404, "Unknown operation.");
}

export async function POST(request: Request, { params }: Context) {
  const { operation } = await params;
  if (operation === "manage" || operation === "import") return proxyAdmin(request, operation, "POST");
  return adminError(404, "Unknown operation.");
}
