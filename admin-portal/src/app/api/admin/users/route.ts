import { proxyAdmin } from "@/data/admin-proxy";

export function POST(request: Request) {
  return proxyAdmin(request, "users", "POST");
}

export function PATCH(request: Request) {
  return proxyAdmin(request, "users", "PATCH");
}
