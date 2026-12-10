import Link from "next/link";
import { ExportCsvButton } from "./export-csv-button";
import { AuditIntegrityCheck } from "./audit-integrity-check";
import { OperationNotice } from "@/components/operation-notice";
import { PageHeading } from "@/components/ui";
import { readLive } from "@/data/live-server";
import type { AuditResults } from "@/domain/live";
import { tablePageSize } from "@/domain/registers";

const registers = [
  ["certificates", "Certificates"], ["programmes", "Programmes"], ["centres", "Learning centres"],
  ["memberships", "Memberships"], ["users", "Staff accounts"],
];

export async function LiveAudit({ filters }: { filters: Record<string, string | string[] | undefined> }) {
  const q = typeof filters.q === "string" ? filters.q.trim().slice(0, 120) : "";
  const register = registers.find(([key]) => key === filters.register)?.[0] ?? "";
  const target = typeof filters.target === "string" ? filters.target.trim().slice(0, 254) : "";
  const rawPage = typeof filters.page === "string" ? Number(filters.page) : 1;
  const page = Number.isInteger(rawPage) && rawPage > 0 && rawPage <= 10000 ? rawPage : 1;
  const params = new URLSearchParams({ q, register, target });
  const [results, integrity] = await Promise.all([
    readLive<AuditResults>("audit", new URLSearchParams({ ...Object.fromEntries(params), page: String(page), limit: String(tablePageSize) })),
    filters.check === "1" ? readLive<{ valid: boolean; count: string; firstError: string | null }>("audit", new URLSearchParams({ check: "1" })) : null,
  ]);
  const base = `/audit?${params}`;
  const log = results.data;
  return (
    <>
      <PageHeading title="Audit log" description="Review staff activity and changes to the live registers." actions={<>
        <ExportCsvButton href={`/api/admin/audit?${params}&export=1`} filename="aipq-audit.csv" />
        <AuditIntegrityCheck />
      </>} />
      {integrity && <p className={integrity.data?.valid ? "feedback-success" : "form-error"} role="status">
        {integrity.data?.valid ? `Integrity check passed for ${integrity.data.count} entries.` : integrity.data
          ? `Integrity check failed${integrity.data.firstError ? ` at entry ${integrity.data.firstError}` : ""}.`
          : "The integrity check is temporarily unavailable."}
      </p>}
      <section className="panel">
        {filters.applied === "1" && <OperationNotice key={params.toString()} successful={Boolean(log)}
          message={log ? "Audit filters applied." : "The audit log could not be loaded."} />}
        <form action="/audit" className="register-toolbar live-filters">
          <input type="hidden" name="applied" value="1" />
          <label className="field">Search activity<input name="q" defaultValue={q} maxLength={120} /></label>
          <label className="field">Exact target<input name="target" defaultValue={target} maxLength={254} /></label>
          <label className="field">Register<select name="register" defaultValue={register}>
            <option value="">All registers</option>
            {registers.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></label>
          <button className="button primary">Apply filters</button>
        </form>
        {log?.entries.length ? <div className="table-scroll"><table>
          <thead><tr><th scope="col">Action</th><th scope="col">Target</th><th scope="col">Actor</th><th scope="col">When (UTC)</th><th scope="col">Hash</th></tr></thead>
          <tbody>{log.entries.map(({ event, sequence, hash }) => <tr key={sequence}>
            <td><strong>{event.action}</strong>{typeof event.detail.reason === "string" && <small className="table-subtext">{event.detail.reason}</small>}</td>
            <td>{event.target}</td><td>{event.actor}</td><td className="nowrap">{event.at.slice(0, 16).replace("T", " ")}</td>
            <td><code title={hash}>{hash.slice(0, 12)}…</code></td>
          </tr>)}</tbody>
        </table></div> : <div className="empty-state"><p>{log ? "No matching activity." : "The audit log is temporarily unavailable."}</p></div>}
        {log && (page > 1 || log.hasMore) && <div className="table-footer"><span>Page {page}</span><div className="pagination">
          {page > 1 && <Link className="button secondary" href={`${base}&page=${page - 1}`}>Previous</Link>}
          {log.hasMore && page < 10000 && <Link className="button secondary" href={`${base}&page=${page + 1}`}>Next</Link>}
        </div></div>}
      </section>
    </>
  );
}
