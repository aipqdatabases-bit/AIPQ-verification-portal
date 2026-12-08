import Link from "next/link";
import { ArrowUpRight, Award, Building2, ShieldCheck, Users } from "lucide-react";
import { PageHeading } from "@/components/ui";
import { readLive } from "@/data/live-server";
import { statusLabel, type OverviewResult } from "@/domain/live";

const metrics = [
  { register: "certificates", label: "Certificates", icon: Award, tone: "blue" },
  { register: "centres", label: "Learning centres", icon: Building2, tone: "green" },
  { register: "memberships", label: "Memberships", icon: Users, tone: "gold" },
] as const;

export async function LiveDashboard() {
  const { data } = await readLive<OverviewResult>("overview");
  return (
    <>
      <PageHeading title="Verification overview" description="Current totals and statuses from the public verification register." actions={
        <Link className="button primary" href="/verify"><ShieldCheck size={18} /> Verify a record</Link>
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
    </>
  );
}
