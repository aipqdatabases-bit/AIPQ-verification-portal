import type { ReactNode } from "react";
import { AdminShell } from "@/components/admin-shell";
import { readLive, requireWorkspace } from "@/data/live-server";
import type { DashboardDetails } from "@/domain/live";
import { hasPermission } from "@/domain/access";

export default async function WorkspaceLayout({ children }: { children: ReactNode }) {
  const workspace = await requireWorkspace();
  const dashboard = workspace.mode === "live" && hasPermission(workspace.user, "dashboard.read")
    ? await readLive<DashboardDetails>("dashboard", new URLSearchParams({ period: "6m" }))
    : null;
  const alerts = dashboard?.data
    ? {
        overdueApprovals: dashboard.data.overdueApprovals ?? 0,
        renewalsDue: dashboard.data.renewalsDue ?? 0,
        outstandingPayments: dashboard.data.outstandingPayments ?? 0,
      }
    : null;

  return <AdminShell workspace={workspace} alerts={alerts}>{children}</AdminShell>;
}
