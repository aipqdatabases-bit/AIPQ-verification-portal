import Link from "next/link";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import { formatRegisterDate } from "@/components/dates";
import { PageHeading, StatusBadge } from "@/components/ui";
import { readLive } from "@/data/live-server";
import { statusLabel, toAdminRecord, type LiveRegister, type RegisterResults, type VerificationResult } from "@/domain/live";
import { registers } from "@/domain/registers";
import { RecordDetails } from "./record-details";

type Filters = { q?: string | string[]; status?: string | string[]; page?: string | string[]; record?: string | string[] };

export async function LiveRegisterPage({ register, filters }: { register: LiveRegister; filters: Filters }) {
  const definition = registers[register];
  const programmes = register === "programmes";
  const base = `/${register}`;
  const q = typeof filters.q === "string" ? filters.q.trim().slice(0, 120) : "";
  const status = definition.statuses.find((value) => value.toLowerCase() === filters.status)?.toLowerCase() ?? "";
  const requestedPage = typeof filters.page === "string" ? Number(filters.page) : 1;
  const page = Number.isInteger(requestedPage) && requestedPage > 0 ? Math.min(requestedPage, 10_000) : 1;
  const reference = !programmes && typeof filters.record === "string" ? filters.record.trim().slice(0, 120) : "";
  const params = new URLSearchParams({ q, status, page: String(page), limit: "20" });
  const [list, detail] = await Promise.all([
    readLive<RegisterResults>(register, params),
    reference ? readLive<{ record: VerificationResult }>(register, new URLSearchParams({ reference })) : null,
  ]);
  const record = detail?.data && toAdminRecord(detail.data.record);
  const result = list.data;

  function href(pageNumber: number, recordId?: string) {
    const query = new URLSearchParams();
    if (q) query.set("q", q);
    if (status) query.set("status", status);
    if (pageNumber > 1) query.set("page", String(pageNumber));
    if (recordId) query.set("record", recordId);
    return query.size ? `${base}?${query}` : base;
  }

  return (
    <>
      <PageHeading title={definition.title} description={programmes ? "Qualifications recorded on issued certificates." : definition.description} />
      {reference && (
        <section className="panel" aria-label="Record details">
          <div className="panel-heading">
            <div><h2>{definition.singular}</h2><p>{reference}</p></div>
            <Link className="button secondary" href={href(page)} prefetch={false}>Close details</Link>
          </div>
          {record
            ? <RecordDetails register={register} record={record} />
            : <p className="modal-body" role="status">{detail?.status === 404 ? "No live record matches this reference." : "The record is temporarily unavailable."}</p>}
        </section>
      )}
      <section className={`panel register-panel${reference ? " recent-panel" : ""}`} aria-label={`${definition.title} register`}>
        <form className="register-toolbar" action={base}>
          <label className="search-box"><Search size={17} /><input aria-label="Search records" name="q" placeholder="Search by name or reference" defaultValue={q} maxLength={120} /></label>
          {!programmes && (
            <select aria-label="Filter by status" name="status" defaultValue={status}>
              <option value="">All statuses</option>
              {definition.statuses.map((value) => <option key={value} value={value.toLowerCase()}>{value}</option>)}
            </select>
          )}
          <button className="button primary">Apply filters</button>
          {(q || status) && <Link className="text-link" href={base} prefetch={false}>Clear filters</Link>}
          {result && <span className="toolbar-count">{result.total.toLocaleString("en-GB")} {result.total === 1 ? "record" : "records"}</span>}
        </form>
        {result && result.records.length > 0 ? (
          <div className="table-scroll"><table>
            <thead><tr>
              <th scope="col">{definition.reference}</th><th scope="col">{definition.name}</th>
              <th scope="col">{definition.summary}</th><th scope="col">{programmes ? "Most recent issue" : definition.date}</th>
              {!programmes && <th scope="col">Status</th>}
            </tr></thead>
            <tbody>{result.records.map((row) => (
              <tr key={row.reference}>
                <td>{programmes ? row.reference : <Link className="record-link" href={href(page, row.reference)} prefetch={false}>{row.reference}</Link>}</td>
                <td className="cell-strong">{row.name}</td><td>{row.summary || "—"}</td><td className="nowrap">{formatRegisterDate(row.date)}</td>
                {!programmes && <td>{row.status ? <StatusBadge status={statusLabel(row.status)} /> : "—"}</td>}
              </tr>
            ))}</tbody>
          </table></div>
        ) : (
          <div className="empty-state"><h2>{result ? "No records on this page" : "Register temporarily unavailable"}</h2>
            <p>{result ? "Try a different search or filter." : "Try again shortly."}</p>
          </div>
        )}
        {result && (page > 1 || result.total > result.limit) && (
          <div className="table-footer">
            <span>Page {page}</span>
            <div className="pagination">
              {page > 1 && <Link className="icon-button" href={href(page - 1)} aria-label="Previous page" prefetch={false}><ChevronLeft size={17} /></Link>}
              {page * result.limit < result.total && page < 10_000 && <Link className="icon-button" href={href(page + 1)} aria-label="Next page" prefetch={false}><ChevronRight size={17} /></Link>}
            </div>
          </div>
        )}
      </section>
    </>
  );
}
