import { proxyAdmin } from "@/data/admin-proxy";

export function POST(request: Request) {
  return proxyAdmin(request, "roles", "POST");
}

export function PATCH(request: Request) {
  return proxyAdmin(request, "roles", "PATCH");
}

export function DELETE(request: Request) {
  return proxyAdmin(request, "roles", "DELETE");
}
