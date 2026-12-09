import Link from "next/link";
import { ChevronLeft, ChevronRight, Download, Plus, Search } from "lucide-react";
import { formatRegisterDate } from "@/components/dates";
import { PageHeading, StatusBadge } from "@/components/ui";
import { readLive } from "@/data/live-server";
import { statusLabel, toAdminRecord, type AuditResults, type EditorData, type EditorRecord, type LiveRegister, type RegisterResults, type VerificationResult } from "@/domain/live";
import { registers } from "@/domain/registers";
import { RecordDetails } from "./record-details";
import { LiveRecordEditor } from "./live-record-editor";
import { CertificateQr, ChangeRecordStatus } from "./live-record-actions";
import { CertificateCells, CertificateHeaders } from "./certificate-register-columns";
import { LiveIssueCertificateDialog } from "./issue-certificate-dialog";

export type RegisterFilters = Record<string, string | string[] | undefined>;

const fields: Record<LiveRegister, { name: string; label: string; type?: string; options?: Record<string, string> }[]> = {
  certificates: [
    { name: "programme", label: "Programme code" }, { name: "level", label: "Qualification level" },
    { name: "centre", label: "Centre ID or legacy centre name" }, { name: "month", label: "Issue month", type: "month" },
    { name: "period", label: "Issue period", options: { week: "This week" } },
  ],
  memberships: [
    { name: "level", label: "Membership level" },
    { name: "admission", label: "Admission route", options: { programme: "Programme", experience: "Work experience" } },
    { name: "payment", label: "Payment status", options: { paid: "Paid", due: "Payment due", overdue: "Overdue", waived: "Waived", outstanding: "Outstanding" } },
  ],
  centres: [{ name: "renewals", label: "Renewal period", options: { soon: "Due within 90 days", overdue: "Overdue" } }], programmes: [],
};

function currentFilter(filters: RegisterFilters, name: string, limit = 200) {
  const value = filters[name];
  return typeof value === "string" ? value.trim().slice(0, limit) : "";
}

function publicQrUrl(reference: string) {
  const publicPortal = process.env.VERIFICATION_PORTAL_URL || process.env.NEXT_PUBLIC_VERIFICATION_PORTAL_URL || "http://localhost:3000";
  try {
    const url = new URL("/qr", publicPortal);
    if (!(url.protocol === "https:" || url.protocol === "http:") || url.username || url.password) return null;
    url.searchParams.set("ref", reference);
    return url.href;
  } catch {
    return null;
  }
}

function AdditionalDetails({ register, record }: { register: LiveRegister; record: EditorRecord }) {
  if (register === "programmes") {
    return <div className="modal-body admin-private-details">
      <h3>{record.name}</h3>
      <p>{record.level || "Level pending"} · {record.subjects?.reduce((total, subject) => total + (subject.credits ?? 0), 0)} credits</p>
      <p><strong>Grade scale</strong> {record.grades?.join(", ") || "Pending configuration"}</p>
      {record.subjects?.length ? <ol>{record.subjects.map((subject) => <li key={subject.code}>{subject.code} · {subject.name} · {subject.credits} credits</li>)}</ol>
        : <p>Add subjects and allowed grades to enable issuance.</p>}
    </div>;
  }
  const details = register === "centres" ? {
    "Registrar code": record.registrar, "Contact name": record.contact, "Contact email": record.email,
  } : register === "memberships" ? {
    Email: record.email, Admission: record.admission ? statusLabel(record.admission) : null, Programme: record.programme,
    Centre: record.centre, Credential: record.credential, Expiry: record.expires ? formatRegisterDate(record.expires) : null,
    Payment: record.payment ? statusLabel(record.payment) : null,
  } : {};
  const visible = Object.entries(details).filter(([, value]) => value);
  return visible.length > 0 && <dl className="modal-body admin-private-details">
    {visible.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
  </dl>;
}

export async function LiveRegisterPage({ register, filters, isAdmin }: { register: LiveRegister; filters: RegisterFilters; isAdmin: boolean }) {
  const definition = registers[register];
  const programmes = register === "programmes";
  const base = `/${register}`;
  const q = currentFilter(filters, "q", 120);
  const status = definition.statuses.find((value) => value.toLowerCase() === filters.status)?.toLowerCase() ?? "";
  const requestedPage = typeof filters.page === "string" ? Number(filters.page) : 1;
  const page = Number.isInteger(requestedPage) && requestedPage > 0 ? Math.min(requestedPage, 10_000) : 1;
  const reference = !programmes || isAdmin ? currentFilter(filters, "record", 120) : "";
  const levelAction = register === "memberships" && filters.levelEdit === "1" ? "edit"
    : register === "memberships" && filters.levelNew === "1" ? "create" : null;
  const editorMode = isAdmin && (filters.new === "1" || (filters.edit === "1" && reference) || levelAction);
  const issuing = isAdmin && register === "certificates" && filters.new === "1";
  const filterFields = fields[register];
  const selectedFilters = filterFields.map(({ name }) => [name, currentFilter(filters, name)] as const).filter(([, value]) => value);
  const params = new URLSearchParams({ q, status, page: String(page), limit: "20" });
  selectedFilters.forEach(([key, value]) => params.set(key, value));
  const [list, detail, editor, history] = await Promise.all([
    readLive<RegisterResults>(register, params),
    reference && !programmes ? readLive<{ record: VerificationResult }>(register, new URLSearchParams({ reference })) : null,
    isAdmin && (reference || editorMode) ? readLive<EditorData>("manage", new URLSearchParams({ register, reference: issuing ? "" : reference })) : null,
    isAdmin && reference && !editorMode ? readLive<AuditResults>("audit", new URLSearchParams({ register, target: reference })) : null,
  ]);
  const result = list.data;
  const current = editor?.data?.record;
  const record = detail?.data && toAdminRecord(detail.data.record);
  if (record && register === "certificates" && current) {
    Object.assign(record.details, {
      dateOfBirth: current.dateOfBirth ?? "",
      passport: current.passport ?? "",
      registrar: current.registrar ?? "",
    });
  }
  const qrUrl = current && register === "certificates" ? publicQrUrl(reference) : null;

  function href(pageNumber: number, recordId?: string, action?: "new" | "edit" | "levelNew" | "levelEdit") {
    const query = new URLSearchParams();
    if (q) query.set("q", q);
    if (status) query.set("status", status);
    selectedFilters.forEach(([key, value]) => query.set(key, value));
    if (pageNumber > 1) query.set("page", String(pageNumber));
    if (recordId) query.set("record", recordId);
    if (action) query.set(action, "1");
    return query.size ? `${base}?${query}` : base;
  }

  return (
    <>
      <PageHeading title={definition.title} description={definition.description} actions={isAdmin && <>
        <Link className="button primary" href={href(page, undefined, "new")} prefetch={false} scroll={register !== "certificates"}>
          <Plus size={16} /> {definition.create}
        </Link>
        {register === "memberships" && <>
          <Link className="button secondary" href={href(page, undefined, "levelNew")} prefetch={false}>Add membership level</Link>
          <Link className="button secondary" href={href(page, undefined, "levelEdit")} prefetch={false}>Edit membership level</Link>
        </>}
        {!programmes && <a className="button secondary" href={`/api/admin/export?${new URLSearchParams({ register, q, status, ...Object.fromEntries(selectedFilters) })}`}>
          <Download size={16} /> Export CSV</a>}
      </>} />
      {issuing && <LiveIssueCertificateDialog options={editor?.data ?? null} close={href(page, reference)} resultBase={href(page)} />}
      {editorMode && !issuing && (editor?.data
        ? <LiveRecordEditor key={`${reference}:${current?.version}:${levelAction}`} register={register} data={editor.data}
          levelAction={levelAction} resultBase={href(page)} close={href(page, reference)} />
        : <section className="panel empty-state" role="alert">The editor is unavailable. Reload the register to try again.</section>)}
      {reference && !editorMode && (
        <section className="panel" aria-label="Record details">
          <div className="panel-heading">
            <div><h2>{definition.singular}</h2><p>{reference}</p></div>
            <div className="page-actions">
              {current && <Link className="button primary" href={href(page, reference, "edit")} prefetch={false}>Edit record</Link>}
              <Link className="button secondary" href={href(page)} prefetch={false}>Close details</Link>
            </div>
          </div>
          {record
            ? <RecordDetails register={register} record={record} />
            : (!programmes || !current) && <p className="modal-body" role="status">{(detail?.status ?? editor?.status) === 404 ? "No live record matches this reference." : "The record is temporarily unavailable."}</p>}
          {current && <AdditionalDetails register={register} record={current} />}
          {qrUrl && <div className="modal-body"><CertificateQr reference={reference} url={qrUrl} /></div>}
          {current && register !== "programmes" && <ChangeRecordStatus key={`${reference}:${current.version}`} register={register} record={current} />}
          {isAdmin && <div className="modal-body record-history"><div className="page-actions"><h3>Record history</h3>
            <Link href={`/audit?${new URLSearchParams({ register, target: reference })}`} className="text-link" prefetch={false}>Open in audit log</Link>
          </div>
            {history?.data?.entries.length ? <ul>{history.data.entries.map(({ sequence, event }) => (
              <li key={sequence}><strong>{event.action}</strong> · {event.actor} · {formatRegisterDate(event.at.slice(0, 10))}
                {typeof event.detail.reason === "string" && <p>{String(event.detail.from)} → {String(event.detail.to)} · {event.detail.reason}</p>}</li>
            ))}</ul> : <p className="muted">{history?.data ? "No changes have been recorded in the audit log." : "History is temporarily unavailable."}</p>}
          </div>}
        </section>
      )}
      <section className={`panel register-panel${reference ? " recent-panel" : ""}`} aria-label={`${definition.title} register`}>
        <form className="register-toolbar live-filters" action={base}>
          <label className="search-box"><Search size={17} /><input aria-label="Search records" name="q" placeholder="Search by name or reference" defaultValue={q} maxLength={120} /></label>
          {!programmes && (
            <select aria-label="Filter by status" name="status" defaultValue={status}>
              <option value="">All statuses</option>
              {definition.statuses.map((value) => <option key={value} value={value.toLowerCase()}>{value}</option>)}
            </select>
          )}
          {filterFields.map(({ name, label, type, options }) => options
            ? <select key={name} aria-label={label} name={name} defaultValue={currentFilter(filters, name)}>
              <option value="">{label} · All</option>
              {Object.entries(options).map(([value, text]) => <option value={value} key={value}>{text}</option>)}
            </select>
            : <label key={name} className="field">{label}<input type={type || "text"} name={name} defaultValue={currentFilter(filters, name)} maxLength={200} /></label>)}
          <button className="button primary">Apply filters</button>
          {(q || status || selectedFilters.length > 0) && <Link className="text-link" href={base} prefetch={false}>Clear filters</Link>}
          {result && <span className="toolbar-count">{result.total.toLocaleString("en-GB")} {result.total === 1 ? "record" : "records"}</span>}
        </form>
        {result && result.records.length > 0 ? (
          <div className="table-scroll"><table>
            <thead><tr>
              <th scope="col">{definition.reference}</th>
              {register === "certificates" ? <CertificateHeaders showIdentity={isAdmin} /> : <>
                <th scope="col">{definition.name}</th>
                <th scope="col">{definition.summary}</th><th scope="col">{programmes ? "Most recent issue" : definition.date}</th>
              </>}
              {!programmes && <th scope="col">Status</th>}
            </tr></thead>
            <tbody>{result.records.map((row) => (
              <tr key={row.reference}>
                  <td>{programmes && !isAdmin ? row.reference : <Link className="record-link" href={href(page, row.reference)} prefetch={false}>{row.reference}</Link>}</td>
                {register === "certificates" ? <CertificateCells row={row} showIdentity={isAdmin} /> : <>
                  <td className="cell-strong">{row.name}</td><td>{row.summary || "—"}</td><td className="nowrap">{formatRegisterDate(row.date)}</td>
                </>}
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
