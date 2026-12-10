import { requireWorkspace } from "@/data/live-server";
import type { DashboardPeriod } from "@/domain/live";
import { Dashboard } from "@/features/dashboard/dashboard";
import { LiveDashboard } from "@/features/dashboard/live-dashboard";

const validPeriods = new Set<DashboardPeriod>(["3m", "6m", "12m", "all"]);

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [workspace, query] = await Promise.all([requireWorkspace(), searchParams]);
  const rawPeriod = typeof query.period === "string" ? query.period : "6m";
  const period: DashboardPeriod = validPeriods.has(rawPeriod as DashboardPeriod)
    ? (rawPeriod as DashboardPeriod)
    : "6m";

  if (workspace.mode === "live") {
    return <LiveDashboard isAdmin={workspace.user.role === "admin"} period={period} issue={query.issue === "1"} periodChanged={query.periodChanged === "1"} />;
  }
  return <Dashboard issue={query.issue === "1"} />;
}
