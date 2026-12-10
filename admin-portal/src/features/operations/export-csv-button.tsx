"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { notifyResult } from "@/components/admin-feedback";
import { excelContentType } from "./certificate-workbook";
import { downloadCsvFile, downloadImportFile } from "./csv";

export function ExportButton({ href, filename }: { href: string; filename: string }) {
  const [pending, setPending] = useState(false);
  const excel = filename.endsWith(".xlsx");
  const format = excel ? "Excel" : "CSV";
  const contentType = excel ? excelContentType : "text/csv";

  async function download() {
    setPending(true);
    try {
      const response = await fetch(href, { cache: "no-store" });
      if (!response.ok || !response.headers.get("content-type")?.startsWith(contentType)) throw new Error();
      const file = await response.blob();
      if (excel) downloadImportFile(file, filename, "Excel");
      else downloadCsvFile(file, filename);
    } catch {
      notifyResult(`The ${format} export could not be downloaded.`, false);
    } finally {
      setPending(false);
    }
  }

  return <button className="button secondary" type="button" disabled={pending} onClick={download}>
    <Download size={16} /> {pending ? `Preparing ${format}…` : `Export ${format}`}
  </button>;
}
