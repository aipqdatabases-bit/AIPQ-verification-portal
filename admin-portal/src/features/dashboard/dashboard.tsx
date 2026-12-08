"use client";

import Link from "next/link";
import { useState } from "react";
import { Activity, ArrowDownToLine, ArrowRight, ArrowUpRight, Award, Building2, ChevronRight, ClipboardList, Plus, Search, ShieldAlert, Users } from "lucide-react";
import { useAdmin } from "@/data/use-admin";
import { demoTraffic } from "@/data/fixtures";
import { canEdit, canView } from "@/domain/registers";
import { formatDate, PageHeading, StatusBadge } from "@/components/ui";

const metricCards = [
  { register: "certificates", title: "Certificates", status: "Valid", icon: Award, tone: "blue" },
  { register: "centres", title: "Learning centres", status: "Approved", icon: Building2, tone: "green" },
  { register: "memberships", title: "Memberships", status: "Active", icon: Users, tone: "gold" },
  { register: "reports", title: "Fraud reports", status: "Open", icon: ShieldAlert, tone: "red" },
] as const;

const weekday = new Intl.DateTimeFormat("en", { weekday: "short", timeZone: "UTC" });
const shortDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

function VerificationChart() {
  const [days, setDays] = useState(7);
  const traffic = demoTraffic.slice(-days);
  const volume = traffic.reduce((sum, day) => sum + day.matches + day.other, 0);
  const from = shortDate.format(new Date(traffic[0].date));
  const to = shortDate.format(new Date(traffic[traffic.length - 1].date));
  const chartMax = 80;

  return (
    <section className="panel chart-panel" aria-labelledby="activity-heading">
      <div className="panel-heading">
        <div><h2 id="activity-heading">Verification activity</h2><p>Public lookups across the three registers</p></div>
        <select className="period-select" value={days} aria-label="Verification chart period" onChange={(event) => setDays(Number(event.target.value))}>
          <option value={7}>Last 7 days</option><option value={14}>Last 14 days</option>
        </select>
      </div>
      <div className="chart-summary"><strong>{volume.toLocaleString("en-GB")}</strong><span>total lookups · {from}–{to}</span></div>
      <div className="chart">
        <div className="chart-axis" aria-hidden="true">{[80, 60, 40, 20, 0].map((tick) => <span key={tick}>{tick}</span>)}</div>
        <div className="chart-plot">
          <div className="chart-grid" aria-hidden="true">{Array.from({ length: 5 }, (_, index) => <span key={index} />)}</div>
          <div className="chart-bars">
            {traffic.map((day, index) => (
              <div className="bar-column" key={day.date} role="img" aria-label={`${formatDate(day.date)}: ${day.matches} matched, ${day.other} no match`}>
                <div className="bar" title={`${formatDate(day.date)} · ${day.matches} matched · ${day.other} no match`} style={{ height: `${100 * (day.matches + day.other) / chartMax}%` }}>
                  <span className="bar-match" style={{ flex: day.matches }} />
                  <span className="bar-other" style={{ flex: day.other }} />
                </div>
                <span className="bar-caption" aria-hidden="true">{days === 7 ? weekday.format(new Date(day.date)) : index % 2 === 0 ? new Date(day.date).getUTCDate() : ""}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="chart-legend"><span><i /> Matched</span><span><i /> No match</span></div>
    </section>
  );
}

export function Dashboard() {
  const { records, role, activity } = useAdmin();
  const metrics = metricCards.filter(({ register }) => canView(role, register));
  const canIssue = canEdit(role, "certificates");
  const showCertificates = canView(role, "certificates");
  const showAudit = canView(role, "audit");
  const quickActions = [
    { label: "Find a certificate", detail: "Search the certificate register", href: "/certificates", icon: Search, tone: "blue", show: showCertificates },
    { label: "Issue a certificate", detail: "Add a credential to the register", href: "/certificates?new=1", icon: Award, tone: "gold", show: canIssue },
    { label: "Import certificates", detail: "Upload a batch from CSV", href: "/bulk-import", icon: ArrowDownToLine, tone: "green", show: canView(role, "bulk-import") },
    { label: "Review fraud reports", detail: "Open the reporting queue", href: "/reports", icon: ShieldAlert, tone: "red", show: canView(role, "reports") },
    { label: "Manage learning centres", detail: "Open the approvals register", href: "/centres", icon: Building2, tone: "green", show: role === "Centre officer" },
    { label: "View audit log", detail: "Review changes to the demo registers", href: "/audit", icon: ClipboardList, tone: "slate", show: role === "Auditor" },
  ].filter(({ show }) => show);

  return (
    <>
      <PageHeading title="Verification overview" description="Manage the registers behind the AIPQ public verification portal." actions={
        canIssue && <Link className="button primary" href="/certificates?new=1"><Plus size={18} /> Issue certificate</Link>
      } />
      {metrics.length > 0 && (
        <div className="stat-grid">
          {metrics.map(({ register, title, status, icon: Icon, tone }) => (
            <Link href={`/${register}`} className="panel stat-card" key={register}>
              <div className="stat-top"><span className={`tile-icon tone-${tone}`}><Icon size={20} /></span><ArrowUpRight size={16} /></div>
              <div className="stat-main"><strong>{records[register].length}</strong><span>{title}</span></div>
              <span className={`stat-caption tone-${tone}`}><i />{records[register].filter((record) => record.status === status).length} {status.toLowerCase()}</span>
            </Link>
          ))}
        </div>
      )}
      <div className={`dashboard-grid${metrics.length === 0 ? " dashboard-single" : ""}`}>
        {metrics.length > 0 && <VerificationChart />}
        <section className="panel quick-panel" aria-labelledby="quick-heading">
          <div className="panel-heading"><div><h2 id="quick-heading">Quick actions</h2><p>Common tasks for your role</p></div></div>
          <div className="quick-list">
            {quickActions.map(({ href, label, detail, icon: Icon, tone }) => (
              <Link className="quick-link" href={href} key={href}>
                <span className={`tile-icon tone-${tone}`}><Icon size={18} /></span>
                <span><strong>{label}</strong><small>{detail}</small></span><ChevronRight size={15} />
              </Link>
            ))}
          </div>
        </section>
      </div>
      {showCertificates && (
        <section className="panel recent-panel" aria-labelledby="recent-heading">
          <div className="panel-heading">
            <div><h2 id="recent-heading">Recent certificates</h2><p>Latest entries by issue date</p></div>
            <Link className="text-link" href="/certificates">View register <ArrowRight size={15} /></Link>
          </div>
          <div className="table-scroll">
            <table>
              <thead><tr><th scope="col">Certificate reference</th><th scope="col">Learner</th><th scope="col">Qualification</th><th scope="col">Issue date</th><th scope="col">Status</th></tr></thead>
              <tbody>
                {[...records.certificates].sort((first, second) => second.date.localeCompare(first.date)).slice(0, 4).map((record) => (
                  <tr key={record.id}><td><Link className="record-link" href={`/certificates?record=${encodeURIComponent(record.id)}`}>{record.reference}</Link></td><td>{record.name}</td><td>{record.summary}</td><td>{formatDate(record.date)}</td><td><StatusBadge status={record.status} /></td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {showAudit && (
        <section className="panel recent-panel" aria-labelledby="updates-heading">
          <div className="panel-heading"><div><h2 id="updates-heading">Recent register activity</h2></div><Link className="text-link" href="/audit">Audit log <ArrowRight size={15} /></Link></div>
          <ul className="activity-list">
            {activity.slice(0, 4).map((entry) => (
              <li key={entry.id}><span className={`tile-icon tone-${entry.tone}`}><Activity size={18} /></span><span><strong>{entry.action}</strong><small>{entry.reference} · {entry.actor}</small></span><time dateTime={entry.at}>{formatDate(entry.at)}</time></li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
