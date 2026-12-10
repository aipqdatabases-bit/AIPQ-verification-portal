"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { notifyError, notifyResult } from "@/components/admin-feedback";
import { QrCode } from "lucide-react";
import { adminMutation } from "@/data/admin-requests";
import { statusLabel, type EditorRecord, type LiveRegister } from "@/domain/live";

export function ChangeRecordStatus({ register, record }: { register: Exclude<LiveRegister, "programmes">; record: EditorRecord }) {
  const router = useRouter();
  const [status, setStatus] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const outcomes = register === "certificates" ? ["valid", "superseded", "revoked"]
    : register === "centres" ? ["approved", "suspended"] : ["active", "inactive"];

  async function change(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !confirmed) return;
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError("");
    try {
      await adminMutation("manage", {
        register, action: "status", reference: record.reference, version: record.version,
        status, reason: form.get("reason"), replacement: form.get("replacement"), confirmed,
      });
      setConfirmed(false);
      router.refresh();
    } catch (cause) {
      notifyError(setError, cause instanceof Error ? cause.message : "The status could not be changed.");
    } finally {
      setPending(false);
    }
  }

  return (
    <details className="modal-body record-status-editor">
      <summary>Change status</summary>
      <form className="admin-editor-form" method="post" onSubmit={change}>
        <fieldset className="admin-form-content" disabled={pending}>
          <div className="form-grid">
            <label className="field">New status<select name="status" value={status} onChange={(event) => setStatus(event.target.value)} required>
              <option value="">Choose a status</option>
              {outcomes.filter((value) => value !== record.status).map((value) => <option key={value} value={value}>{statusLabel(value)}</option>)}
            </select></label>
            {status === "superseded" && <label className="field">Replacement certificate reference<input name="replacement" maxLength={120} required /></label>}
          </div>
          <label className="field">Reason<textarea name="reason" maxLength={500} rows={2} required /></label>
          <label>
            <input type="checkbox" name="confirmed" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} required />
            {" "}I confirm this change to the public verification status.
          </label>
        </fieldset>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="button primary" type="submit" disabled={pending || !confirmed}>{pending ? "Saving…" : "Apply status change"}</button>
      </form>
    </details>
  );
}

export function CertificateQr({ reference, url }: { reference: string; url: string }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function download() {
    setPending(true);
    setError("");
    try {
      const { default: QRCode } = await import("qrcode");
      const image = await QRCode.toDataURL(url, { width: 512, margin: 4 });
      const link = document.createElement("a");
      link.href = image;
      link.download = `AIPQ-QR-${reference.replaceAll("/", "-")}.png`;
      link.click();
      notifyResult("QR code download started.");
    } catch {
      notifyError(setError, "The QR code could not be generated.");
    } finally {
      setPending(false);
    }
  }

  return <div className="qr-actions">
    <a href={url} target="_blank" rel="noreferrer" className="text-link">Open public verification</a>
    <button className="button secondary" type="button" disabled={pending} onClick={download}>
      <QrCode size={16} /> {pending ? "Generating…" : "Download QR code"}
    </button>
    {error && <p className="form-error" role="alert">{error}</p>}
  </div>;
}
