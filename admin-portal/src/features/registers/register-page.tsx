"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowDownToLine, ChevronLeft, ChevronRight, Plus, Search } from "lucide-react";
import { navigation } from "@/components/navigation";
import { formatDate, PageHeading, StatusBadge } from "@/components/ui";
import { useAdmin } from "@/data/use-admin";
import type { Register } from "@/domain/admin";
import { canEdit, registers } from "@/domain/registers";
import { downloadCsv } from "@/features/operations/csv";
import { RecordDialog } from "./record-dialog";
import { CertificateCells, CertificateHeaders } from "./certificate-register-columns";
import { DemoIssueCertificateDialog } from "./demo-issue-certificate-dialog";

const pageSize = 8;

export function RegisterPage({ register, recordId, create }: { register: Register; recordId?: string; create: boolean }) {
  const workspace = useAdmin();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [notice, setNotice] = useState("");
  const definition = registers[register];
  const canWrite = canEdit(workspace.role, register);
  const canCreate = Boolean(canWrite && definition.create);
  const records = workspace.records[register];
  const selected = records.find((record) => record.id === recordId);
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
              <thead><tr><th scope="col">{definition.reference}</th>
                {register === "certificates" ? <CertificateHeaders showIdentity={canWrite} /> : <>
                  <th scope="col">{definition.name}</th><th scope="col">{definition.summary}</th><th scope="col">{definition.date}</th>
                </>}
                <th scope="col">Status</th><th scope="col"><span className="sr-only">Details</span></th>
              </tr></thead>
              <tbody>{filtered.slice(offset, offset + pageSize).map((record) => (
                <tr key={record.id}>
                  <td><Link scroll={false} className="record-link" href={`/${register}?record=${encodeURIComponent(record.id)}`}>{record.reference}</Link></td>
                  {register === "certificates" ? <CertificateCells showIdentity={canWrite} row={{
                    ...record, learnerReference: record.details.learnerReference, dateOfBirth: record.details.dateOfBirth,
                    centreName: record.details.centre, registrar: record.details.registrar, passport: record.details.passport || record.details.maskedIdentity,
                  }} /> : <><td className="cell-strong">{record.name}</td><td>{record.summary}</td><td className="nowrap">{formatDate(record.date)}</td></>}
                  <td><StatusBadge status={record.status} /></td>
                  <td><Link scroll={false} className="icon-button row-link" aria-label={`View ${record.reference}`} href={`/${register}?record=${encodeURIComponent(record.id)}`}><ChevronRight size={17} /></Link></td>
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
      {register === "certificates" && create && canCreate && <DemoIssueCertificateDialog close={close} saved={() => {
        setNotice("Certificate issued in the demo register.");
        close();
      }} />}
      {(!(register === "certificates" && create && canCreate) && (selected || (create && canCreate))) && (
        <RecordDialog key={selected?.id ?? "new"} register={register} record={selected} editable={canWrite} close={close} saved={() => {
          setNotice(selected ? "Record updated in the demo register." : "Record added to the demo register.");
          close();
        }} />
      )}
    </>
  );
}
