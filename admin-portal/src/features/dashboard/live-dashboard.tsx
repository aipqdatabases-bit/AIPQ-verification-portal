import Link from "next/link";
import { ArrowUpRight, Award, Bell, Building2, ShieldCheck, Users } from "lucide-react";
import { PageHeading } from "@/components/ui";
import { readLive } from "@/data/live-server";
import { statusLabel, type AuditResults, type DashboardDetails, type OverviewResult } from "@/domain/live";

const metrics = [
  { register: "certificates", label: "Certificates", icon: Award, tone: "blue" },
  { register: "centres", label: "Learning centres", icon: Building2, tone: "green" },
  { register: "memberships", label: "Memberships", icon: Users, tone: "gold" },
] as const;

export async function LiveDashboard({ isAdmin }: { isAdmin: boolean }) {
  const [{ data }, details, audit] = await Promise.all([
    readLive<OverviewResult>("overview"),
    isAdmin ? readLive<DashboardDetails>("dashboard") : null,
    isAdmin ? readLive<AuditResults>("audit") : null,
  ]);
  const stats = details?.data;
  return (
    <>
      <PageHeading title="Verification overview" description="Current totals and statuses from the public verification register." actions={
        <>
          {isAdmin && <Link className="button primary" href="/certificates?new=1">Issue certificate</Link>}
          <Link className={`button ${isAdmin ? "secondary" : "primary"}`} href="/verify"><ShieldCheck size={18} /> Verify a record</Link>
        </>
      } />
      {data ? (
        <div className="stat-grid">
          {metrics.map(({ register, label, icon: Icon, tone }) => {
            const statuses = Object.entries(data.totals[register]);
            return (
              <Link key={register} href={`/${register}`} className="panel stat-card" prefetch={false}>
                <div className="stat-top"><span className={`tile-icon tone-${tone}`}><Icon size={20} /></span><ArrowUpRight size={16} /></div>
                <div className="stat-main"><strong>{statuses.reduce((total, [, count]) => total + count, 0).toLocaleString("en-GB")}</strong><span>{label}</span></div>
                {statuses.length > 0 && <span className="muted">{statuses.map(([status, count]) => `${count} ${statusLabel(status).toLowerCase()}`).join(" · ")}</span>}
              </Link>
            );
          })}
        </div>
      ) : <p className="form-error" role="status">Register totals are temporarily unavailable.</p>}
      {isAdmin && <>
        <div className="page-actions admin-dashboard-actions">
          <Link className="button secondary" href="/centres?new=1">Add learning centre</Link>
          <Link className="button secondary" href="/memberships?new=1">Add membership</Link>
          <Link className="button secondary" href="/bulk-import">Import certificates</Link>
        </div>
        <div className="team-grid">
          <section className="panel" aria-labelledby="notifications-heading">
            <div className="panel-heading"><h2 id="notifications-heading">Notifications</h2><Bell size={19} /></div>
            {stats && data ? <ul className="modal-body admin-summary-list">
              <li><Link className="record-link" href="/centres?status=suspended">{data.totals.centres.suspended ?? 0} suspended centres</Link></li>
              <li><Link className="record-link" href="/centres?renewals=soon">{stats.renewalsDue} centre approvals due within 90 days</Link></li>
              <li><Link className="record-link" href="/certificates?period=week">{stats.issuedThisWeek} certificates issued this week</Link></li>
              <li><Link className="record-link" href="/memberships?payment=outstanding">{stats.outstandingPayments} memberships with outstanding payments</Link></li>
            </ul> : <p className="modal-body muted">Notifications are temporarily unavailable.</p>}
          </section>
          <section className="panel" aria-labelledby="activity-heading">
            <div className="panel-heading"><h2 id="activity-heading">Recent activity</h2><Link href="/audit" className="text-link">Audit log</Link></div>
            {audit?.data?.entries.length ? <ul className="modal-body admin-summary-list">
              {audit.data.entries.slice(0, 6).map(({ sequence, event }) => <li key={sequence}>
                <strong>{event.action}</strong> · {event.target}<small className="table-subtext">{event.actor} · {event.at.slice(0, 10)}</small>
              </li>)}
            </ul> : <p className="modal-body muted">{audit?.data ? "No activity recorded yet." : "Recent activity is temporarily unavailable."}</p>}
          </section>
          <section className="panel" aria-labelledby="by-programme-heading">
            <div className="panel-heading"><h2 id="by-programme-heading">Certificates by programme</h2></div>
            {stats?.programmes.length ? <ul className="modal-body admin-summary-list">
              {stats.programmes.map(({ code, total }) => <li key={code}><Link className="record-link" href={`/certificates?programme=${encodeURIComponent(code)}`}>{code}</Link> · {total}</li>)}
            </ul> : <p className="modal-body muted">{stats ? "No live certificates recorded yet." : "Programme counts are temporarily unavailable."}</p>}
          </section>
        </div>
      </>}
    </>
  );
}
