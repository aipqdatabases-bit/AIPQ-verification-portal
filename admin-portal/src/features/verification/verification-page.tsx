"use client";

import { useState, type FormEvent } from "react";
import { ArrowDownToLine, Search } from "lucide-react";
import { PageHeading } from "@/components/ui";
import { toAdminRecord, verificationTypes, type VerificationResult, type VerificationType } from "@/domain/live";
import { RecordDetails } from "@/features/registers/record-details";

type Request = { type: VerificationType; query: string };

export function VerificationPage() {
  const [type, setType] = useState<VerificationType>("cert");
  const [query, setQuery] = useState("");
  const [pending, setPending] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState("");
  const [checked, setChecked] = useState<{ request: Request; result: VerificationResult }>();
  const record = checked && toAdminRecord(checked.result);

  async function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const request = { type, query: query.trim() };
    if (!request.query) return;
    setPending(true);
    setError("");
    setChecked(undefined);
    try {
      const response = await fetch("/api/verification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(request),
      });
      const body = await response.json() as { result?: VerificationResult; error?: string };
      if (!response.ok || !body.result) throw new Error(body.error || "Verification is temporarily unavailable.");
      setChecked({ request, result: body.result });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Verification is temporarily unavailable.");
    } finally {
      setPending(false);
    }
  }

  async function downloadLetter() {
    if (!checked || downloading) return;
    setDownloading(true);
    setError("");
    try {
      const response = await fetch("/api/verification", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/pdf" },
        body: JSON.stringify(checked.request),
      });
      if (!response.ok || response.headers.get("content-type") !== "application/pdf") {
        throw new Error("The verification letter is temporarily unavailable.");
      }
      const file = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      const filename = response.headers.get("content-disposition")?.match(/filename="(AIPQ-Verification-Letter-[A-Z0-9-]+\.pdf)"/)?.[1];
      link.href = file;
      link.download = filename ?? "AIPQ-Verification-Letter.pdf";
      link.click();
      setTimeout(() => URL.revokeObjectURL(file), 1000);
    } catch {
      setError("The verification letter is temporarily unavailable.");
    } finally {
      setDownloading(false);
    }
  }

  return (
    <>
      <PageHeading title="Verify a record" description="Check a certificate, learning centre or membership against the public verification portal." />
      <section className="panel" aria-label="Verification search">
        <form className="register-toolbar" onSubmit={verify}>
          <select aria-label="Verification type" value={type} onChange={(event) => { setType(event.target.value as VerificationType); setQuery(""); }} disabled={pending}>
            <option value="cert">Certificate</option><option value="centre">Learning centre</option><option value="member">Membership</option>
          </select>
          <label className="search-box"><Search size={17} /><input aria-label="Reference or centre name" placeholder={type === "centre" ? "Approval ID or centre name" : "Enter the reference"} value={query} maxLength={120} onChange={(event) => setQuery(event.target.value)} required disabled={pending} /></label>
          <button className="button primary" disabled={pending}>{pending ? "Checking…" : "Verify record"}</button>
        </form>
      </section>
      {error && <p className="form-error recent-panel" role="alert">{error}</p>}
      {checked && (
        <section className="panel recent-panel">
          <div className="panel-heading">
            <div><h2>{record ? "Verification result" : "No matching record"}</h2><p>{checked.result.id}{checked.result.reference && ` · ${checked.result.reference}`}{checked.result.isDemo && " · Demo record"}</p></div>
            <button type="button" className="button secondary" disabled={downloading} onClick={downloadLetter}><ArrowDownToLine size={17} />{downloading ? "Preparing…" : "Download letter"}</button>
          </div>
          {record && <RecordDetails register={verificationTypes[checked.result.type]} record={record} />}
        </section>
      )}
    </>
  );
}
