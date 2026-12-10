"use client";

import { PaginatedTable } from "@/components/paginated-table";
import { useState, type FormEvent } from "react";
import { notifyError, notifyResult } from "@/components/admin-feedback";
import { Download, FileUp, Trash2 } from "lucide-react";
import { Modal, PageHeading } from "@/components/ui";
import { adminMutation } from "@/data/admin-requests";
import { hasPermission } from "@/domain/access";
import type { AdminUser } from "@/domain/live";
import { downloadImportFile } from "./csv";
import { importRegisters, importTemplate, readImportCsv, readImportWorkbook, type BatchRow, type ImportRegister } from "./import-workbook";

type ImportResult = {
  index: number;
  row: number;
  status: "ready" | "duplicate" | "error" | "imported";
  error?: string;
  reference?: string;
  duplicateSource?: "register" | "batch";
  matchedIndex?: number;
};

function groupRepeats(results: ImportResult[]) {
  const groups = new Map<number, ImportResult[]>();
  const byIndex = new Map(results.map((item) => [item.index, item]));
  for (const item of results) {
    if (item.duplicateSource !== "batch" || item.matchedIndex === undefined) continue;
    const first = byIndex.get(item.matchedIndex);
    if (!first) continue;
    const group = groups.get(first.index) ?? [first];
    group.push(item);
    groups.set(first.index, group);
  }
  return [...groups.values()];
}

function rowDetails(row: BatchRow, register: ImportRegister) {
  const fields = register === "centres" ? [row.location, row.contact, row.email, row.scope]
    : register === "memberships" ? [row.level, row.title, row.email, row.date, row.expires, row.payment]
    : [row.qualification ?? row.programme, row.date, row.overallResult,
      Array.isArray(row.subjects) ? row.subjects.map(({ name, grade }) => `${name} (${grade})`).join(", ") : row.grades];
  return fields.flat().filter((value): value is string => typeof value === "string" && Boolean(value)).join(" · ");
}

const instructions = {
  certificates: "Fill in Results and Certificate Summary. Use one Results row per subject and one summary row per certificate.",
  centres: "Enter city, state and country separately. Use programme codes separated by a pipe (|). Leave Centre ID blank to generate one.",
  memberships: "Use programme or experience for Admission Route and paid, due, overdue or waived for Payment Status. Leave Membership Number blank to generate one.",
};

export function LiveImport({ user }: { user: AdminUser }) {
  const allowedRegisters = (Object.keys(importRegisters) as ImportRegister[]).filter((key) => hasPermission(user, `${key}.manage`));
  const [register, setRegister] = useState<ImportRegister>(allowedRegisters[0] ?? "certificates");
  const [source, setSource] = useState("");
  const [fileRows, setFileRows] = useState<BatchRow[]>();
  const [filename, setFilename] = useState("");
  const [batch, setBatch] = useState<BatchRow[]>([]);
  const [results, setResults] = useState<ImportResult[]>();
  const [phase, setPhase] = useState<"preview" | "commit">("preview");
  const [showDuplicates, setShowDuplicates] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const ready = results?.filter(({ status }) => status === "ready") ?? [];
  const duplicates = results?.filter(({ status }) => status === "duplicate") ?? [];
  const registerDuplicates = duplicates.filter(({ duplicateSource }) => duplicateSource !== "batch");
  const repeatGroups = groupRepeats(results ?? []);

  function resetValidation() {
    setResults(undefined);
    setConfirmed(false);
    setShowDuplicates(false);
    setError("");
  }

  async function download() {
    try {
      downloadImportFile(await importTemplate(register), `aipq-${register}-template.xlsx`, "Excel template");
    } catch {
      notifyError(setError, "The Excel template could not be prepared.");
    }
  }

  async function load(file?: File) {
    if (!file) return;
    setPending(true);
    resetValidation();
    setFileRows(undefined);
    setFilename("");
    setSource("");
    try {
      if (file.size > 500_000) throw new Error("Choose a file smaller than 500 KB.");
      if (/\.xlsx$/i.test(file.name)) {
        setFileRows(await readImportWorkbook(file, register));
      } else if (/\.csv$/i.test(file.name)) {
        setSource(await file.text());
      } else {
        throw new Error("Choose an Excel (.xlsx) or CSV file.");
      }
      setFilename(file.name);
      notifyResult("File loaded.");
    } catch (cause) {
      notifyError(setError, cause instanceof Error ? cause.message : "The file could not be read.");
    } finally {
      setPending(false);
    }
  }

  async function run(action: "preview" | "commit", rows: BatchRow[], removedDuplicates = false) {
    if (pending) return;
    setPending(true);
    setError("");
    try {
      if (rows.length > 250) throw new Error("Use a batch with up to 250 records.");
      const payload = { register, action, rows, confirmed };
      if (new TextEncoder().encode(JSON.stringify(payload)).length > 500_000) throw new Error("Split this file into smaller batches.");
      const response = rows.length ? await adminMutation<{ results: ImportResult[] }>("import", payload) : { results: [] };
      if (removedDuplicates) setFileRows(rows);
      setBatch(rows);
      setResults(response.results);
      setPhase(action);
      setConfirmed(false);
      setShowDuplicates(response.results.some(({ status }) => status === "duplicate"));
      const succeeded = response.results.filter(({ status }) => status === (action === "preview" ? "ready" : "imported")).length;
      const skipped = response.results.length - succeeded;
      notifyResult(`${succeeded} ${action === "preview" ? "ready to import" : "imported"}${skipped ? `, ${skipped} duplicate or invalid` : ""}.`, succeeded > 0 || !skipped);
    } catch (cause) {
      notifyError(setError, cause instanceof Error ? cause.message : "The batch could not be processed.");
    } finally {
      setPending(false);
    }
  }

  function preview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      const rows = fileRows ?? readImportCsv(source, register);
      if (!rows.length) throw new Error("Add at least one record to the file.");
      void run("preview", rows);
    } catch (cause) {
      notifyError(setError, cause instanceof Error ? cause.message : "The file could not be read.");
    }
  }

  function removeDuplicates(indices: number[]) {
    if (pending) return;
    const remaining = batch.filter((_, index) => !indices.includes(index));
    if (phase === "commit") {
      setResults(results?.filter(({ index }) => !indices.includes(index)));
      if (duplicates.length === indices.length) setShowDuplicates(false);
      notifyResult("Duplicate records removed from the results.");
      return;
    }
    void run("preview", remaining, true);
  }

  function rowLabel(item: ImportResult) {
    return `${batch[item.index]?.sheet ?? (/\.xlsx$/i.test(filename) ? importRegisters[register].sheet : "CSV")} row ${item.row}`;
  }

  return (
    <>
      <PageHeading title="Bulk import" description="Validate a batch before adding records to a register." actions={
        <button className="button secondary" type="button" onClick={() => void download()}>
          <Download size={16} /> Download template
        </button>
      } />
      <section className="panel">
        <form className="modal-body admin-editor-form" method="post" onSubmit={preview}>
          <label className="field">Register
            <select value={register} disabled={pending} onChange={(event) => {
              setRegister(event.target.value as ImportRegister);
              setFileRows(undefined);
              setFilename("");
              setSource("");
              resetValidation();
            }}>
              {allowedRegisters.map((value) => <option key={value} value={value}>{importRegisters[value].label}</option>)}
            </select>
          </label>
          <p className="muted">{instructions[register]} Replace the example records before uploading.</p>
          <label className="button secondary file-picker"><FileUp size={16} /> Upload Excel or CSV
            <input type="file" className="sr-only" aria-label="Upload Excel or CSV" accept=".xlsx,.csv" disabled={pending} onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              void load(file);
            }} />
          </label>
          {filename && <p className="muted">{filename}</p>}
          {!fileRows && <label className="field">CSV contents<textarea value={source} onChange={(event) => {
            setSource(event.target.value);
            setFilename("");
            resetValidation();
          }} rows={5} disabled={pending} /></label>}
          <button className="button primary" type="submit" disabled={pending || !(fileRows?.length || source.trim())}>{pending ? "Processing…" : "Validate batch"}</button>
        </form>
        {error && <p className="form-error modal-body" role={showDuplicates ? undefined : "alert"}>{error}</p>}
      </section>
      {results && <section className="panel recent-panel">
        <div className="panel-heading"><div><h2>{phase === "preview" ? "Batch preview" : "Import results"}</h2>
          <p role="status">{phase === "preview" ? `${ready.length} ready` : `${results.filter(({ status }) => status === "imported").length} imported`} · {duplicates.length} duplicates · {results.filter(({ status }) => status === "error").length} errors</p>
        </div>{duplicates.length > 0 && <button type="button" className="button secondary" onClick={() => setShowDuplicates(true)}>Review duplicates</button>}</div>
        <PaginatedTable key={phase} header={<thead><tr><th scope="col">Source row</th><th scope="col">Name</th><th scope="col">Result</th><th scope="col">Details</th></tr></thead>}
          rows={results.map((item) => <tr key={item.index}><td>{rowLabel(item)}</td><td>{batch[item.index]?.name}</td>
            <td className="capitalize">{item.status}</td><td>{item.error ?? item.reference ?? "—"}</td></tr>)} />
        {phase === "preview" && ready.length > 0 && <div className="modal-body admin-editor-form">
          <label><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} disabled={pending || duplicates.length > 0} /> Add the valid records to the register.</label>
          <button className="button primary" type="button" disabled={pending || !confirmed || duplicates.length > 0}
            onClick={() => void run("commit", ready.map(({ index }) => batch[index]))}>Commit valid rows</button>
        </div>}
      </section>}
      {showDuplicates && duplicates.length > 0 && <Modal title="Duplicate records" close={() => { if (!pending) setShowDuplicates(false); }} wide>
        <div className="modal-body admin-editor-form">
          <p>Remove rows that already exist in the register, or choose one row to keep for each repeat in the file.</p>
          {error && <p className="form-error" role="alert">{error}</p>}
          <PaginatedTable header={<thead><tr><th scope="col">Source row</th><th scope="col">Record</th><th scope="col">Duplicate source</th><th scope="col">Actions</th></tr></thead>}
            rows={[
              ...registerDuplicates.map((item) => <tr key={item.index}>
                <td>{rowLabel(item)}</td><td>{batch[item.index]?.name}</td>
                <td><div>Already exists in register</div>{item.reference && <div className="muted">{item.reference}</div>}
                  {item.error && <div className="muted">{item.error}</div>}</td>
                <td><button type="button" className="button secondary" disabled={pending} onClick={() => removeDuplicates([item.index])}><Trash2 size={16} /> Remove row</button></td>
              </tr>),
              ...repeatGroups.flatMap((group) => group.map((item) => <tr key={item.index}>
                <td>{rowLabel(item)}</td>
                <td>{batch[item.index].name}<div className="muted">{rowDetails(batch[item.index], register)}</div>
                  {batch[item.index].problem && <div className="form-error">{batch[item.index].problem}</div>}</td>
                <td><div>Repeated in file</div><div className="muted">{group.filter(({ index }) => index !== item.index).map(rowLabel).join(", ")}</div></td>
                <td><button type="button" className="button secondary" disabled={pending}
                  aria-label={`Keep ${rowLabel(item)}`} onClick={() => removeDuplicates(group.filter(({ index }) => index !== item.index).map(({ index }) => index))}>Keep this row</button></td>
              </tr>)),
            ]} />
        </div>
        <div className="modal-footer">
          <button type="button" className="button secondary" disabled={pending} onClick={() => setShowDuplicates(false)}>Close</button>
          {registerDuplicates.length > 1 && <button type="button" className="button primary" disabled={pending}
            onClick={() => removeDuplicates(registerDuplicates.map(({ index }) => index))}>Remove all register duplicates</button>}
        </div>
      </Modal>}
    </>
  );
}
