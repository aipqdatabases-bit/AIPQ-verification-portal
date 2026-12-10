import { OperationNotice } from "@/components/operation-notice";
import { readLive } from "@/data/live-server";
import { hasPermission } from "@/domain/access";
import type { AdminUser } from "@/domain/live";
import { isLiveRegister, type DashboardDetails, type DashboardPeriod, type EditorData, type OverviewResult } from "@/domain/live";
import { LiveIssueCertificateDialog } from "@/features/registers/issue-certificate-dialog";
import { OverviewView, type OverviewActivityRow, type OverviewQuickAction } from "./overview-view";

function formatActionLabel(register: string, action: string) {
  if (action === "Record created") {
    switch (register) {
      case "certificates":
        return "Certificate issued";
      case "centres":
        return "Learning centre added";
      case "memberships":
        return "Membership created";
      case "programmes":
        return "Programme added";
      default:
        return action;
    }
  }
  if (action === "Record edited") {
    switch (register) {
      case "certificates":
        return "Certificate updated";
      case "centres":
        return "Learning centre updated";
      case "memberships":
        return "Membership updated";
      case "programmes":
        return "Programme updated";
      default:
        return action;
    }
  }
  return action;
}

function activityHref(register: string, action: string, target: string) {
  if (action === "Workbook imported") return "/certificates";
  if (register === "users") return "/team";
  if (!isLiveRegister(register)) return null;
  if (register === "programmes") return `/programmes?record=${encodeURIComponent(target)}`;
  return `/${register}?record=${encodeURIComponent(target)}`;
}

export async function LiveDashboard({
  user,
  period,
  issue,
  periodChanged,
}: {
  user: AdminUser;
  period: DashboardPeriod;
  issue: boolean;
  periodChanged: boolean;
}) {
  const reports = hasPermission(user, "dashboard.read");
  const showIssueDialog = hasPermission(user, "certificates.manage") && issue;
  const overviewHref = period === "6m" ? "/" : `/?period=${period}`;
  const issueHref = `${overviewHref}${overviewHref.includes("?") ? "&" : "?"}issue=1`;
  const [{ data: overview }, details, editor] = await Promise.all([
    readLive<OverviewResult>("overview"),
    reports ? readLive<DashboardDetails>("dashboard", new URLSearchParams({ period })) : null,
    showIssueDialog ? readLive<EditorData>("manage", new URLSearchParams({ register: "certificates" })) : null,
  ]);

  const stats = details?.data ?? null;
  const totalCertificates = typeof stats?.totalCertificates === "number"
    ? stats.totalCertificates
    : overview
      ? Object.values(overview.totals.certificates).reduce((sum, count) => sum + count, 0)
      : null;
  const activeCentres = typeof stats?.activeCentres === "number"
    ? stats.activeCentres
    : overview
      ? (overview.totals.centres.approved ?? 0)
      : null;
  const suspendedCentres = typeof stats?.suspendedCentres === "number"
    ? stats.suspendedCentres
    : overview
      ? (overview.totals.centres.suspended ?? 0)
      : null;

  const quickActions: OverviewQuickAction[] = [
    hasPermission(user, "certificates.manage")
      ? { label: "Issue Certificate", href: issueHref, icon: "certificate", primary: true, scroll: false }
      : { label: "Browse Certificates", href: "/certificates", icon: "certificate", primary: true },
    hasPermission(user, "centres.manage")
      ? { label: "Add Learning Centre", href: "/centres?new=1", icon: "centre" }
      : { label: "Browse Learning Centres", href: "/centres", icon: "centre" },
    hasPermission(user, "memberships.manage")
      ? { label: "Add Membership", href: "/memberships?new=1", icon: "membership" }
      : { label: "Browse Memberships", href: "/memberships", icon: "membership" },
  ];

  const recentActivity: OverviewActivityRow[] | null = Array.isArray(stats?.recentActivity)
    ? stats.recentActivity.slice(0, 6).map(({ sequence, event, targetName }) => ({
        id: sequence,
        register: event.register,
        action: formatActionLabel(event.register, event.action),
        target: event.target,
        targetName,
        actor: event.actor,
        at: event.at,
        href: event.register === "users" && !hasPermission(user, "users.manage") ? null : activityHref(event.register, event.action, event.target),
      }))
    : null;

  const renderedAt = stats?.serverTime && Number.isFinite(Date.parse(stats.serverTime))
    ? Date.parse(stats.serverTime)
    : null;

  return <>
    {reports && periodChanged && <OperationNotice key={period} successful={Boolean(stats)}
      message={stats ? "Reporting period updated." : "The report could not be loaded."} />}
    <OverviewView
      data={{
        period,
        totalCertificates,
        certificateChangePercent: stats?.certificateComparison?.changePercent ?? null,
        activeCentres,
        activeCentresChangePercent: null,
        verificationSuccessRate: null,
        verificationRateChangePp: null,
        verificationSparkline: null,
        pendingReviews: null,
        pendingReviewsChangePercent: null,
        issuanceTrend: Array.isArray(stats?.issuanceTrend) ? stats.issuanceTrend : null,
        programmes: Array.isArray(stats?.programmes) ? stats.programmes : null,
        approvalStatus: {
          approved: activeCentres,
          pendingReview: null,
          rejected: null,
          suspended: suspendedCentres,
        },
        attentionItems: stats && typeof stats.renewalsDue === "number" && typeof stats.outstandingPayments === "number"
          ? [
              ...(typeof stats.overdueApprovals === "number"
                ? [{ label: "centre approvals overdue", count: stats.overdueApprovals, href: "/centres?renewals=overdue", icon: "overdue" as const }]
                : []),
              { label: "centre approvals expiring", count: stats.renewalsDue, href: "/centres?renewals=soon", icon: "expiring" as const },
              { label: "memberships with outstanding payments", count: stats.outstandingPayments, href: "/memberships?payment=outstanding", icon: "payment" as const },
            ]
          : null,
        recentActivity,
        quickActions,
        canViewAudit: hasPermission(user, "audit.read"),
        renderedAt,
      }}
    />
    {showIssueDialog && <LiveIssueCertificateDialog options={editor?.data ?? null} close={overviewHref} resultBase="/certificates" />}
  </>;
}
