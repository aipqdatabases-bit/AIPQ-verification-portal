import Link from "next/link";
import { ChevronLeft, ChevronRight, Plus, Search } from "lucide-react";
import { ExportCsvButton } from "@/features/operations/export-csv-button";
import { OperationNotice } from "@/components/operation-notice";
import { formatRegisterDate } from "@/components/dates";
import { PageHeading, StatusBadge } from "@/components/ui";
import { readLive } from "@/data/live-server";
import { statusLabel, toAdminRecord, type AuditResults, type EditorData, type EditorRecord, type LiveRegister, type RegisterResults, type VerificationResult } from "@/domain/live";
import { certificatePageSize, registers } from "@/domain/registers";
import { RecordDetails } from "./record-details";
import { LiveRecordEditor } from "./live-record-editor";
import { CertificateQr, ChangeRecordStatus } from "./live-record-actions";
import { CertificateCells, CertificateHeaders } from "./certificate-register-columns";
import { LiveIssueCertificateDialog } from "./issue-certificate-dialog";
import { LiveCentreRegistrationDialog } from "./centre-registration-dialog";
import { LiveCatalogueDialog } from "./live-catalogue-dialog";
import { LiveDeleteRecordDialog } from "./delete-record-dialog";
import { LiveRecordViewDialog } from "./live-record-view-dialog";
import { RecordActions } from "./record-actions";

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
  const certificates = register === "certificates";
  const programmes = register === "programmes";
  const base = `/${register}`;
  const q = currentFilter(filters, "q", 120);
  const status = definition.statuses.find((value) => value.toLowerCase() === filters.status)?.toLowerCase() ?? "";
  const requestedPage = typeof filters.page === "string" ? Number(filters.page) : 1;
  const page = Number.isInteger(requestedPage) && requestedPage > 0 ? Math.min(requestedPage, 10_000) : 1;
  const reference = currentFilter(filters, "record", 120);
  const levelAction = register === "memberships" && filters.levelEdit === "1" ? "edit"
    : register === "memberships" && filters.levelNew === "1" ? "create" : null;
  const creatingInModal = isAdmin && filters.new === "1";
  const editing = isAdmin && filters.edit === "1" && Boolean(reference) && !creatingInModal;
  const editorMode = creatingInModal || editing || (isAdmin && Boolean(levelAction));
  const deleting = isAdmin && filters.delete === "1" && Boolean(reference) && !editorMode;
  const viewing = Boolean(reference) && !editorMode && !deleting;
  const catalogueDialog = (programmes || register === "memberships") && (creatingInModal || (editing && !levelAction));
  const filterFields = fields[register];
  const selectedFilters = filterFields.map(({ name }) => [name, currentFilter(filters, name)] as const).filter(([, value]) => value);
  const params = new URLSearchParams({ q, status, page: String(page), limit: String(certificates ? certificatePageSize : 20) });
  selectedFilters.forEach(([key, value]) => params.set(key, value));
  const [list, detail, editor, history, programmeDetail] = await Promise.all([
    readLive<RegisterResults>(register, params),
    viewing && !programmes ? readLive<{ record: VerificationResult }>(register, new URLSearchParams({ reference })) : null,
    isAdmin && (reference || editorMode) ? readLive<EditorData>("manage", new URLSearchParams({ register, reference: creatingInModal ? "" : reference })) : null,
    isAdmin && viewing ? readLive<AuditResults>("audit", new URLSearchParams({ register, target: reference })) : null,
    !isAdmin && viewing && programmes ? readLive<{ record: EditorRecord }>("programmes", new URLSearchParams({ reference })) : null,
  ]);
  const result = list.data;
  const current = editor?.data?.record;
  const programmeRecord = programmes ? current ?? programmeDetail?.data?.record : null;
  const viewRecord = programmeRecord ?? current;
  const record = detail?.data && toAdminRecord(detail.data.record);
  if (record && register === "certificates" && current) {
    Object.assign(record.details, {
      dateOfBirth: current.dateOfBirth ?? "",
      passport: current.passport ?? "",
      registrar: current.registrar ?? "",
    });
  }
  const qrUrl = current && register === "certificates" ? publicQrUrl(reference) : null;

  function href(pageNumber: number, recordId?: string, action?: "new" | "edit" | "delete" | "levelNew" | "levelEdit") {
    const query = new URLSearchParams();
    if (q) query.set("q", q);
    if (status) query.set("status", status);
    selectedFilters.forEach(([key, value]) => query.set(key, value));
    if (pageNumber > 1) query.set("page", String(pageNumber));
    if (recordId) query.set("record", recordId);
    if (action) query.set(action, "1");
    return query.size ? `${base}?${query}` : base;
  }

  const deletePage = result?.records.some((row) => row.reference === reference)
    ? Math.max(1, Math.min(page, Math.ceil((result.total - 1) / result.limit))) : page;

  return (
    <>
      <PageHeading title={definition.title} description={definition.description} actions={isAdmin && <>
        <Link className="button primary" href={href(page, undefined, "new")} prefetch={false} scroll={false}>
          <Plus size={16} /> {definition.create}
        </Link>
        {register === "memberships" && <>
          <Link className="button secondary" href={href(page, undefined, "levelNew")} prefetch={false}>Add membership level</Link>
          <Link className="button secondary" href={href(page, undefined, "levelEdit")} prefetch={false}>Edit membership level</Link>
        </>}
        {!programmes && <ExportCsvButton filename={`aipq-${register}.csv`} href={`/api/admin/export?${new URLSearchParams({ register, q, status, ...Object.fromEntries(selectedFilters) })}`} />}
      </>} />
      {(creatingInModal || (editing && current)) && certificates && <LiveIssueCertificateDialog key={current?.reference ?? "new"} current={current ?? undefined} options={editor?.data ?? null} close={href(page, reference)} resultBase={href(page)} />}
      {(creatingInModal || (editing && current)) && register === "centres" && <LiveCentreRegistrationDialog key={current?.reference ?? "new"} current={current ?? undefined} programmes={editor?.data?.programmes ?? null} close={href(page, reference)} resultBase={href(page)} />}
      {catalogueDialog && (creatingInModal || current
        ? <LiveCatalogueDialog key={`${register}:${editing ? reference : "new"}:${current?.version}`} register={register} editing={editing}
          data={editor?.data ?? null} close={href(page, reference)} resultBase={href(page)} />
        : <section className="panel empty-state" role="alert">The editor is unavailable. Reload the register to try again.</section>)}
      {editorMode && !creatingInModal && !catalogueDialog && !(editing && current && (certificates || register === "centres")) && (editor?.data
        ? <LiveRecordEditor key={`${reference}:${current?.version}:${levelAction}`} register={register} data={editor.data}
          levelAction={levelAction} resultBase={href(page)} close={href(page, reference)} />
        : <section className="panel empty-state" role="alert">The editor is unavailable. Reload the register to try again.</section>)}
      {deleting && (current
        ? <LiveDeleteRecordDialog key={reference} register={register} record={current} title={`Delete ${definition.singular.toLowerCase()}`}
          close={href(page)} result={href(deletePage)} />
        : <LiveRecordViewDialog title={`Delete ${definition.singular.toLowerCase()}`} reference={reference} close={href(page)}>
          <p className="modal-body" role="alert">{editor?.status === 404 ? "No live record matches this reference." : "The record is temporarily unavailable."}</p>
        </LiveRecordViewDialog>)}
      {viewing && (
        <LiveRecordViewDialog key={reference} title={`View ${definition.singular.toLowerCase()}`} reference={reference}
          close={href(page)} edit={current ? href(page, reference, "edit") : undefined}>
          {record
            ? <RecordDetails register={register} record={record} />
            : !programmeRecord && <p className="modal-body" role="status">{(detail?.status ?? editor?.status ?? programmeDetail?.status) === 404 ? "No live record matches this reference." : "The record is temporarily unavailable."}</p>}
          {viewRecord && <AdditionalDetails register={register} record={viewRecord} />}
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
        </LiveRecordViewDialog>
      )}
      <section className={`panel register-panel${reference ? " recent-panel" : ""}`} aria-label={`${definition.title} register`}>
        {filters.applied === "1" && <OperationNotice key={params.toString()} successful={Boolean(result)}
          message={result ? "Register filters applied." : "The register could not be loaded."} />}
        <form className="register-toolbar live-filters" action={base}>
          <input type="hidden" name="applied" value="1" />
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
              <th scope="col">{certificates ? "Reference" : definition.reference}</th>
              {certificates ? <CertificateHeaders /> : <>
                <th scope="col">{definition.name}</th>
                <th scope="col">{definition.summary}</th><th scope="col">{programmes ? "Most recent issue" : definition.date}</th>
              </>}
              {!programmes && <th scope="col">Status</th>}
              <th scope="col">Actions</th>
            </tr></thead>
            <tbody>{result.records.map((row) => (
              <tr key={row.reference}>
                  <td><Link className="record-link" href={href(page, row.reference)} prefetch={false} scroll={false}>{row.reference}</Link></td>
                {certificates ? <CertificateCells row={row} /> : <>
                  <td className="cell-strong">{row.name}</td><td>{row.summary || "—"}</td><td className="nowrap">{formatRegisterDate(row.date)}</td>
                </>}
                {!programmes && <td>{row.status ? <StatusBadge status={statusLabel(row.status)} /> : "—"}</td>}
                <td><RecordActions reference={row.reference} view={href(page, row.reference)}
                  edit={isAdmin ? href(page, row.reference, "edit") : undefined}
                  remove={isAdmin ? href(page, row.reference, "delete") : undefined} /></td>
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
