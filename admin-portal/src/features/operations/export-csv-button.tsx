"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { notifyResult } from "@/components/admin-feedback";
import { downloadCsvFile } from "./csv";

export function ExportCsvButton({ href, filename }: { href: string; filename: string }) {
  const [pending, setPending] = useState(false);

  async function download() {
    setPending(true);
    try {
      const response = await fetch(href, { cache: "no-store" });
      if (!response.ok || !response.headers.get("content-type")?.startsWith("text/csv")) throw new Error();
      downloadCsvFile(await response.blob(), filename);
    } catch {
      notifyResult("The CSV export could not be downloaded.", false);
    } finally {
      setPending(false);
    }
  }

  return <button className="button secondary" type="button" disabled={pending} onClick={download}>
    <Download size={16} /> {pending ? "Preparing CSV…" : "Export CSV"}
  </button>;
}
