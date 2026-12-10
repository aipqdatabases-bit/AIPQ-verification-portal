"use client";

import { useState } from "react";
import { notifyResult } from "@/components/admin-feedback";

export function AuditIntegrityCheck() {
  const [pending, setPending] = useState(false);

  async function check() {
    setPending(true);
    try {
      const response = await fetch("/api/admin/audit?check=1", { cache: "no-store" });
      if (!response.ok) throw new Error();
      const data = await response.json() as { valid: boolean; count: string; firstError: string | null };
      notifyResult(data.valid ? `Integrity check passed for ${data.count} entries.`
        : `Integrity check failed${data.firstError ? ` at entry ${data.firstError}` : ""}.`, data.valid);
    } catch {
      notifyResult("The integrity check is temporarily unavailable.", false);
    } finally {
      setPending(false);
    }
  }

  return <button type="button" className="button secondary" disabled={pending} onClick={check}>
    {pending ? "Checking integrity…" : "Run integrity check"}
  </button>;
}
