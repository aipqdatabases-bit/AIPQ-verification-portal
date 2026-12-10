import { adminError, privateHeaders } from "@/data/admin-access";
import { proxyAdmin } from "@/data/admin-proxy";
import { certificateWorkbook, excelContentType, type WorkbookCertificate } from "@/features/operations/certificate-workbook";

type Context = { params: Promise<{ operation: string }> };

export async function GET(request: Request, { params }: Context) {
  const { operation } = await params;
  const query = new URL(request.url).searchParams;
  if (operation === "audit") return proxyAdmin(request, "audit", "GET", query);
  const register = query.get("register");
  if (operation === "export" && (register === "certificates" || register === "centres" || register === "memberships")) {
    query.set("export", "1");
    if (register === "certificates") {
      query.set("format", "xlsx");
      const response = await proxyAdmin(request, register, "GET", query);
      if (!response.ok) return response;
      try {
        const { certificates } = await response.json() as { certificates: WorkbookCertificate[] };
        return new Response(await certificateWorkbook(certificates), {
          headers: {
            ...privateHeaders,
            "Content-Type": excelContentType,
            "Content-Disposition": 'attachment; filename="aipq-certificates.xlsx"',
          },
        });
      } catch {
        return adminError(502, "The certificate workbook could not be prepared.");
      }
    }
    return proxyAdmin(request, register, "GET", query);
  }
  return adminError(404, "Unknown operation.");
}

export async function POST(request: Request, { params }: Context) {
  const { operation } = await params;
  if (operation === "manage" || operation === "import") return proxyAdmin(request, operation, "POST");
  return adminError(404, "Unknown operation.");
}
