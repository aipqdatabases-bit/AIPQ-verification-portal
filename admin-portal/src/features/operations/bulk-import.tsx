"use client";

import { useState, type ChangeEvent } from "react";
import { notifyError } from "@/components/admin-feedback";
import toast from "react-hot-toast";
import { ArrowDownToLine, FileUp, UploadCloud } from "lucide-react";
import { PageHeading } from "@/components/ui";
import { adminRepository } from "@/data/browser-repository";
import { useAdmin } from "@/data/use-admin";
import type { AdminRecord, RecordInput } from "@/domain/admin";
import { validateRecord } from "@/domain/registers";
import { downloadCsv, parseCsv } from "./csv";

const headings = ["Reference", "Learner name", "Qualification", "Qualification code", "Issue date"];

export function BulkImport() {
  const workspace = useAdmin();
  const [preview, setPreview] = useState<{ filename: string; inputs: RecordInput[] }>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function loadFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;
    setPreview(undefined);
    setError("");
    setBusy(true);
    try {
      if (file.size > 500_000) throw new Error("Choose a CSV file smaller than 500 KB.");
      const [header, ...rows] = parseCsv(await file.text());
      if (!header || header.length !== headings.length || headings.some((label, index) => header[index].toLowerCase() !== label.toLowerCase())) {
        throw new Error("The columns must match the template. Download a fresh copy and try again.");
      }
      if (!rows.length) throw new Error("Add at least one certificate to import.");
      const certificates = [...workspace.records.certificates];
      const staged = { ...workspace, records: { ...workspace.records, certificates } };
      const inputs = rows.map((row, index) => {
        if (row.length !== headings.length) throw new Error(`Record ${index + 1} has the wrong number of columns.`);
        const [reference, name, summary, programmeCode, date] = row;
        const input: RecordInput = { reference: reference.toUpperCase(), name, summary, date, status: "Valid", details: { programmeCode }, subjects: [] };
        const problem = validateRecord(staged, "certificates", input);
        if (problem) throw new Error(`Record ${index + 1}: ${problem}`);
        const stagedRecord: AdminRecord = { ...input, id: `import-${index}` };
        certificates.push(stagedRecord);
        return input;
      });
      setPreview({ filename: file.name, inputs });
      toast.success(`${inputs.length} ${inputs.length === 1 ? "record" : "records"} ready to import.`);
    } catch (cause) {
      notifyError(setError, cause instanceof Error ? cause.message : "Unable to read this CSV file.");
    } finally {
      setBusy(false);
    }
  }

  async function importRecords() {
    if (!preview) return;
    setBusy(true);
    setError("");
    try {
      await adminRepository.execute({ type: "import", inputs: preview.inputs });
      toast.success(`${preview.inputs.length} certificate${preview.inputs.length === 1 ? "" : "s"} imported into the demo register.`);
      setPreview(undefined);
    } catch (cause) {
      notifyError(setError, cause instanceof Error ? cause.message : "Unable to import certificates.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeading title="Bulk import" description="Preview and add new certificate records from a CSV file." actions={
        <button type="button" onClick={() => downloadCsv("aipq-certificate-template.csv", [headings])} className="button secondary"><ArrowDownToLine size={17} /> Download template</button>
      } />
      <section className="panel upload-panel">
        <div className="panel-heading"><div><h2>Upload certificate CSV</h2><p>Use the template column order and enter issue dates as YYYY-MM-DD.</p></div></div>
        <div className="upload-area">
          <span className="tile-icon tone-blue"><UploadCloud size={24} /></span>
          <label className="file-picker"><input type="file" className="sr-only" accept=".csv,text/csv" disabled={busy} onChange={loadFile} /><span className="button primary"><FileUp size={17} /> Choose CSV file</span></label>
          <small>Maximum file size 500 KB</small>
        </div>
        {error && <p role="alert" className="form-error">{error}</p>}
        {preview && (
          <div className="import-preview">
            <div className="panel-heading"><div><h2>Import preview</h2><p>{preview.filename} · {preview.inputs.length} records</p></div><button className="button primary" type="button" disabled={busy} onClick={importRecords}>Import records</button></div>
            <div className="table-scroll"><table><thead><tr>{headings.map((heading) => <th scope="col" key={heading}>{heading}</th>)}</tr></thead>
              <tbody>{preview.inputs.slice(0, 8).map((record) => <tr key={record.reference}><td>{record.reference}</td><td>{record.name}</td><td>{record.summary}</td><td>{record.details.programmeCode}</td><td>{record.date}</td></tr>)}</tbody></table></div>
            {preview.inputs.length > 8 && <p className="muted">Showing the first 8 records.</p>}
          </div>
        )}
      </section>
    </>
  );
}
