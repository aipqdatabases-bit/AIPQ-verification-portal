"use client";

import { useState } from "react";
import { Search } from "lucide-react";
import { formatDate, PageHeading } from "@/components/ui";
import { useAdmin } from "@/data/use-admin";
import { staff } from "@/domain/registers";

const access = {
  Administrator: "Manage all demo registers, reports and imports. View the audit log and demo accounts.",
  "Certificate officer": "Manage certificates and memberships, view programmes and import certificates.",
  "Centre officer": "Manage learning centre records and approval status.",
  "Verification officer": "Read certificate, centre, membership and fraud report records.",
  Auditor: "Read the workspace audit log.",
};

export function TeamPage() {
  return (
    <>
      <PageHeading title="Users & roles" description="Review the permissions available to each demo account." />
      <section className="panel" aria-label="Demo staff">
        <div className="table-scroll"><table>
          <thead><tr><th scope="col">Staff member</th><th scope="col">Role</th><th scope="col">Workspace access</th></tr></thead>
          <tbody>{staff.map((account) => (
            <tr key={account.role}>
              <td><span className="staff-cell"><span className="avatar">{account.initials}</span><strong>{account.name}</strong></span></td>
              <td className="nowrap">{account.role}</td><td>{access[account.role]}</td>
            </tr>
          ))}</tbody>
        </table></div>
      </section>
    </>
  );
}

export function AuditPage() {
  const { activity } = useAdmin();
  const [query, setQuery] = useState("");
  const filtered = activity.filter((entry) =>
    [entry.action, entry.actor, entry.reference, entry.description].some((value) => value.toLowerCase().includes(query.trim().toLowerCase()))
  );

  return (
    <>
      <PageHeading title="Audit log" description="Review register updates made in this demo workspace." />
      <section className="panel register-panel" aria-label="Audit entries">
        <div className="register-toolbar"><label className="search-box"><Search size={17} /><input aria-label="Search audit entries" placeholder="Search by action, reference or staff" value={query} onChange={(event) => setQuery(event.target.value)} /></label><span className="toolbar-count">{filtered.length} entries</span></div>
        {filtered.length ? (
          <div className="table-scroll"><table>
            <thead><tr><th scope="col">Event</th><th scope="col">Reference</th><th scope="col">Staff member</th><th scope="col">Date (UTC)</th></tr></thead>
            <tbody>{filtered.map((entry) => (
              <tr key={entry.id}><td><strong>{entry.action}</strong><small className="table-subtext">{entry.description}</small></td><td>{entry.reference}</td><td>{entry.actor}</td><td className="nowrap">{formatDate(entry.at)}</td></tr>
            ))}</tbody>
          </table></div>
        ) : <div className="empty-state"><h2>No matching entries</h2><p>Try a different search.</p></div>}
      </section>
    </>
  );
}
