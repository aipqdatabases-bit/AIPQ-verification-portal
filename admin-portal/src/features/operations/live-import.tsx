"use client";

import { PaginatedTable } from "@/components/paginated-table";
import { useState, type FormEvent } from "react";
import { notifyError, notifyResult } from "@/components/admin-feedback";
import { Download, FileUp } from "lucide-react";
import { PageHeading } from "@/components/ui";
import { adminMutation } from "@/data/admin-requests";
import { downloadCsv, parseCsv } from "./csv";

const headers = ["reference", "name", "programme", "centre", "date", "registrar", "grades", "maskedIdentity", "overallResult"];
const aliases: Record<string, string> = {
  learner_name: "name", programme_code: "programme", centre_id: "centre", date_issued: "date",
  maskedidentity: "maskedIdentity", overallresult: "overallResult",
};
type ImportRow = { row: number; status: "ready" | "duplicate" | "error" | "imported"; error?: string; reference?: string };

function csvRows(source: string) {
  const [rawHeadings, ...rows] = parseCsv(source);
  const headings = rawHeadings?.map((label) => aliases[label.toLowerCase()] ?? label.toLowerCase());
  if (!headings || new Set(headings).size !== headings.length || !["name", "programme", "centre", "date"].every((key) => headings.includes(key))) {
    throw new Error("Use the template columns. Name, programme, centre and date are required.");
  }
  if (rows.length === 0 || rows.length > 250) throw new Error("Use a CSV with 1 to 250 data rows.");
  return rows.map((row) => {
    const values = Object.fromEntries(headers.map((key) => [key, row[headings.indexOf(key)] ?? ""]));
    return { ...values, invalidColumns: row.length !== headings.length, grades: values.grades ? values.grades.split("|").map((grade) => grade.trim()) : [] };
  });
}

export function LiveImport() {
  const [source, setSource] = useState("");
  const [results, setResults] = useState<ImportRow[]>();
  const [phase, setPhase] = useState<"preview" | "commit">("preview");
  const [confirmed, setConfirmed] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const ready = results?.filter(({ status }) => status === "ready").length ?? 0;
  const imported = results?.filter(({ status }) => status === "imported").length ?? 0;

  function update(text: string) {
    setSource(text);
    setResults(undefined);
    setPhase("preview");
    setConfirmed(false);
    setError("");
  }

  async function load(file?: File) {
    if (!file) return;
    if (file.size > 350_000) {
      notifyError(setError, "Choose a CSV smaller than 350 KB.");
      return;
    }
    try {
      update(await file.text());
      notifyResult("CSV loaded.");
    } catch {
      notifyError(setError, "The file could not be read.");
    }
  }

  async function run(action: "preview" | "commit") {
    if (pending) return;
    setPending(true);
    setError("");
    try {
      if (new TextEncoder().encode(source).length > 350_000) throw new Error("Use a CSV smaller than 350 KB.");
      const rows = csvRows(source);
      const response = await adminMutation<{ results: ImportRow[] }>("import", { action, rows, confirmed });
      setResults(response.results);
      const succeeded = response.results.filter(({ status }) => status === (action === "preview" ? "ready" : "imported")).length;
      const skipped = response.results.length - succeeded;
      notifyResult(`${succeeded} ${action === "preview" ? "ready to import" : "imported"}${skipped ? `, ${skipped} skipped or invalid` : ""}.`, succeeded > 0);
      setPhase(action);
      setConfirmed(false);
    } catch (cause) {
      notifyError(setError, cause instanceof Error ? cause.message : "The batch could not be processed.");
    } finally {
      setPending(false);
    }
  }

  function preview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run("preview");
  }

  return (
    <>
      <PageHeading title="Bulk certificate import" description="Validate a CSV batch before issuing certificates." actions={
        <button className="button secondary" type="button" onClick={() => downloadCsv("aipq-certificate-template.csv", [headers])}>
          <Download size={16} /> Download template
        </button>
      } />
      <section className="panel">
        <form className="modal-body admin-editor-form" method="post" onSubmit={preview}>
          <label className="button secondary file-picker"><FileUp size={16} /> Upload CSV
            <input type="file" className="sr-only" aria-label="Upload CSV" accept=".csv,text/csv" disabled={pending} onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              void load(file);
            }} />
          </label>
          <p className="muted">Use a programme code and centre ID. Separate grades with a pipe (|) in subject order. Leave the reference blank for new certificates.</p>
          <label className="field">CSV contents<textarea name="csv" value={source} onChange={(event) => update(event.target.value)} rows={7} required disabled={pending} /></label>
          <button className="button primary" type="submit" disabled={pending || !source.trim()}>{pending ? "Processing…" : "Validate batch"}</button>
        </form>
        {error && <p className="form-error modal-body" role="alert">{error}</p>}
      </section>
      {results && <section className="panel recent-panel">
        <div className="panel-heading"><div><h2>{phase === "preview" ? "Batch preview" : "Import results"}</h2>
          <p role="status">{phase === "preview" ? `${ready} ready` : `${imported} imported`} · {results.filter(({ status }) => status === "duplicate").length} duplicates · {results.filter(({ status }) => status === "error").length} errors</p>
        </div></div>
        <PaginatedTable key={phase} header={<thead><tr><th scope="col">CSV row</th><th scope="col">Result</th><th scope="col">Details</th></tr></thead>}
          rows={results.map((item) => <tr key={item.row}><td>{item.row}</td>
            <td className="capitalize">{item.status}</td><td>{item.error ?? item.reference ?? "—"}</td></tr>)} />
        {phase === "preview" && ready > 0 && <div className="modal-body admin-editor-form">
          <label><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} disabled={pending} /> Issue the certificates in valid rows.</label>
          <button className="button primary" type="button" disabled={pending || !confirmed} onClick={() => void run("commit")}>Commit valid rows</button>
        </div>}
      </section>}
    </>
  );
}
