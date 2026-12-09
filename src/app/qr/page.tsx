import { VerificationPortal } from "../verification-portal";
import { verificationUnavailable, type VerificationResponse } from "../verification";

export const metadata = { title: "Verify an AIPQ certificate", robots: { index: false, follow: false } };

async function lookup(reference: string): Promise<VerificationResponse> {
  if (!reference || reference.length > 120) return { error: "Enter a certificate reference as printed." };
  try {
    const endpoint = new URL("/api/verification", process.env.VERIFICATION_BACKEND_URL);
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "cert", query: reference }),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    });
    if (response.ok || response.status === 400) return await response.json();
    await response.body?.cancel();
  } catch {
    // Connection details stay on the server.
  }
  return { error: verificationUnavailable };
}

export default async function CertificateQrPage({ searchParams }: { searchParams: Promise<{ ref?: string | string[] }> }) {
  const { ref } = await searchParams;
  const reference = typeof ref === "string" ? ref.trim().slice(0, 121) : "";
  return <VerificationPortal initialCertificate={reference} initialOutcome={await lookup(reference)} />;
}
