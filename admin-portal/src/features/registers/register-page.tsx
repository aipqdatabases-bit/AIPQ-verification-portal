"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowDownToLine, ChevronLeft, ChevronRight, Plus, Search } from "lucide-react";
import { navigation } from "@/components/navigation";
import { formatDate, PageHeading, StatusBadge } from "@/components/ui";
import { useAdmin } from "@/data/use-admin";
import { adminRepository } from "@/data/browser-repository";
import type { Register } from "@/domain/admin";
import { canEdit, certificatePageSize, registers } from "@/domain/registers";
import { downloadCsv } from "@/features/operations/csv";
import { RecordDialog } from "./record-dialog";
import { CertificateCells, CertificateHeaders } from "./certificate-register-columns";
import { DemoIssueCertificateDialog } from "./demo-issue-certificate-dialog";
import { DemoCentreRegistrationDialog } from "./demo-centre-registration-dialog";
import { DemoCatalogueDialog } from "./demo-catalogue-dialog";
import { DeleteRecordDialog } from "./delete-record-dialog";
import { RecordActions } from "./record-actions";

export function RegisterPage({ register, recordId, create, edit, remove }: {
  register: Register; recordId?: string; create: boolean; edit: boolean; remove: boolean;
}) {
  const workspace = useAdmin();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [notice, setNotice] = useState("");
  const definition = registers[register];
  const certificates = register === "certificates";
  const pageSize = certificates ? certificatePageSize : 8;
  const canWrite = canEdit(workspace.role, register);
  const canCreate = Boolean(canWrite && definition.create);
  const creating = create && canCreate;
  const records = workspace.records[register];
  const selected = records.find((record) => record.id === recordId);
  const catalogue = register === "programmes" || register === "memberships";
  const editing = register !== "reports" && !creating && edit && canWrite && Boolean(selected);
  const deleting = register !== "reports" && !creating && !editing && remove && canWrite && Boolean(selected);
  const editCatalogue = catalogue && editing;
  const recordUrl = (id: string, action?: "edit" | "delete") => `/${register}?${new URLSearchParams({ record: id, ...(action ? { [action]: "1" } : {}) })}`;
  const selectedUrl = recordUrl(recordId ?? "");
  const normalized = query.trim().toLowerCase();
  const filtered = records.filter((record) =>
    (!status || record.status === status)
    && [record.name, record.reference, record.summary].some((value) => value.toLowerCase().includes(normalized))
  );
  const lastPage = Math.max(1, Math.ceil(filtered.length / pageSize));
  const visiblePage = Math.min(page, lastPage);
  const offset = (visiblePage - 1) * pageSize;
  const Icon = navigation[register].icon;

  function close() {
    router.replace(`/${register}`, { scroll: false });
  }

  function exportRecords() {
    downloadCsv(`aipq-${register}.csv`, [
      [definition.reference, definition.name, definition.summary, definition.date, "Status"],
      ...filtered.map((record) => [record.reference, record.name, record.summary, record.date, record.status]),
    ]);
  }

  return (
    <>
      <PageHeading title={definition.title} description={definition.description} actions={
        <>
          <button type="button" className="button secondary" onClick={exportRecords} disabled={!filtered.length}><ArrowDownToLine size={17} /> Export CSV</button>
          {canCreate && <Link href={`/${register}?new=1`} scroll={false} className="button primary"><Plus size={17} />{definition.create}</Link>}
        </>
      } />
      {notice && <div className="feedback-success" role="status">{notice}</div>}
      {recordId && !selected && <p className="form-error" role="status">This record could not be found in the demo register.</p>}
      <section className="panel register-panel" aria-label={`${definition.title} register`}>
        <div className="register-toolbar">
          <label className="search-box"><Search size={17} /><input aria-label="Search records" placeholder="Search by name or reference" value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }} /></label>
          <select aria-label="Filter by status" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}>
            <option value="">All statuses</option>{definition.statuses.map((item) => <option key={item}>{item}</option>)}
          </select>
          <span className="toolbar-count">{filtered.length} {filtered.length === 1 ? "record" : "records"}</span>
        </div>
        {filtered.length ? (
          <div className="table-scroll">
            <table>
              <thead><tr><th scope="col">{certificates ? "Reference" : definition.reference}</th>
                {certificates ? <CertificateHeaders /> : <>
                  <th scope="col">{definition.name}</th><th scope="col">{definition.summary}</th><th scope="col">{definition.date}</th>
                </>}
                <th scope="col">Status</th><th scope="col">{register === "reports" ? <span className="sr-only">Details</span> : "Actions"}</th>
              </tr></thead>
              <tbody>{filtered.slice(offset, offset + pageSize).map((record) => (
                <tr key={record.id}>
                  <td><Link scroll={false} className="record-link" href={recordUrl(record.id)}>{record.reference}</Link></td>
                  {certificates ? <CertificateCells row={{
                    ...record, learnerReference: record.details.learnerReference,
                    centreName: record.details.centre, qualificationLevel: record.details.level,
                  }} /> : <><td className="cell-strong">{record.name}</td><td>{record.summary}</td><td className="nowrap">{formatDate(record.date)}</td></>}
                  <td><StatusBadge status={record.status} /></td>
                  <td>{register === "reports" ? <Link scroll={false} className="icon-button row-link" aria-label={`View ${record.reference}`} href={recordUrl(record.id)}><ChevronRight size={17} /></Link>
                    : <RecordActions reference={record.reference} view={recordUrl(record.id)}
                      edit={canWrite ? recordUrl(record.id, "edit") : undefined} remove={canWrite ? recordUrl(record.id, "delete") : undefined} />}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        ) : (
          <div className="empty-state"><span className="tile-icon tone-blue"><Icon size={20} /></span><h2>No matching records</h2><p>Try a different search or status.</p><button className="button secondary" type="button" onClick={() => { setQuery(""); setStatus(""); setPage(1); }}>Clear filters</button></div>
        )}
        {filtered.length > 0 && (
          <div className="table-footer">
            <span>Showing {offset + 1}–{Math.min(offset + pageSize, filtered.length)} of {filtered.length}</span>
            <div className="pagination">
              <button className="icon-button" type="button" aria-label="Previous page" disabled={visiblePage === 1} onClick={() => setPage(visiblePage - 1)}><ChevronLeft size={17} /></button>
              <span>Page {visiblePage} of {lastPage}</span>
              <button className="icon-button" type="button" aria-label="Next page" disabled={visiblePage === lastPage} onClick={() => setPage(visiblePage + 1)}><ChevronRight size={17} /></button>
            </div>
          </div>
        )}
      </section>
      {certificates && (creating || editing) && <DemoIssueCertificateDialog key={editing ? selected?.id : "new"} current={editing ? selected : undefined}
        close={editing ? () => router.replace(selectedUrl, { scroll: false }) : close} saved={() => {
        setNotice(editing ? "Certificate updated in the demo register." : "Certificate issued in the demo register.");
        if (editing) router.replace(selectedUrl, { scroll: false });
        else close();
      }} />}
      {register === "centres" && (creating || editing) && <DemoCentreRegistrationDialog key={editing ? selected?.id : "new"} current={editing ? selected : undefined}
        close={editing ? () => router.replace(selectedUrl, { scroll: false }) : close} saved={() => {
        setNotice(editing ? "Learning centre updated in the demo register." : "Learning centre registered in the demo register.");
        if (editing) router.replace(selectedUrl, { scroll: false });
        else close();
      }} />}
      {catalogue && (creating || editCatalogue) && <DemoCatalogueDialog key={editCatalogue ? selected?.id : "new"} register={register}
        current={editCatalogue ? selected : undefined} close={editCatalogue ? () => router.replace(selectedUrl, { scroll: false }) : close} saved={() => {
          setNotice(editCatalogue ? "Record updated in the demo register." : "Record added to the demo register.");
          if (editCatalogue) router.replace(selectedUrl, { scroll: false });
          else close();
        }} />}
      {deleting && selected && <DeleteRecordDialog key={selected.id} title={`Delete ${definition.singular.toLowerCase()}`}
        name={selected.name} reference={selected.reference} close={close} remove={async (confirmation) => {
          await adminRepository.execute({ type: "delete", register, id: selected.id, confirmation });
          setNotice("Record deleted from the demo register.");
          close();
        }} />}
      {!deleting && !editing && !(creating && register !== "reports") && (selected || creating) && (
        <RecordDialog key={`${selected?.id ?? "new"}:${editing}`} register={register} record={selected} editable={canWrite} close={close}
          initialEditing={editing} onCancelEdit={editing ? () => router.replace(selectedUrl, { scroll: false }) : undefined}
          onEdit={register !== "reports" ? () => router.push(`${selectedUrl}&edit=1`, { scroll: false }) : undefined} saved={() => {
          setNotice(selected ? "Record updated in the demo register." : "Record added to the demo register.");
          close();
        }} />
      )}
    </>
  );
}
