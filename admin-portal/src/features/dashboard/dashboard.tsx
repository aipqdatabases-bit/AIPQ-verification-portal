"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { demoTraffic } from "@/data/fixtures";
import { useAdmin } from "@/data/use-admin";
import type { DashboardPeriod, IssuanceTrendPoint } from "@/domain/live";
import { canEdit, canView } from "@/domain/registers";
import { DemoIssueCertificateDialog } from "@/features/registers/demo-issue-certificate-dialog";
import { OverviewView, type OverviewQuickAction } from "./overview-view";

const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function buildMonthSeries(period: DashboardPeriod, dates: string[], referenceIso: string): {
  points: IssuanceTrendPoint[];
  changePercent: number | null;
} {
  const refYear = Number(referenceIso.slice(0, 4));
  const refMonth = Number(referenceIso.slice(5, 7)) - 1;

  if (period === "all") {
    const counts = new Map<string, number>();
    for (const date of dates) {
      if (!/^\d{4}-\d{2}/.test(date)) continue;
      const ym = date.slice(0, 7);
      counts.set(ym, (counts.get(ym) ?? 0) + 1);
    }
    const points = [...counts.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, count]) => {
        const y = Number(month.slice(0, 4));
        const m = Number(month.slice(5, 7)) - 1;
        return {
          month,
          label: `${monthNames[m]} '${String(y).slice(2)}`,
          fullLabel: `${monthNames[m]} ${y}`,
          count,
        };
      });
    return { points, changePercent: null };
  }

  const countMonths = period === "3m" ? 3 : period === "12m" ? 12 : 6;
  const counts = new Map<string, number>();
  for (const date of dates) {
    if (!/^\d{4}-\d{2}/.test(date)) continue;
    const ym = date.slice(0, 7);
    counts.set(ym, (counts.get(ym) ?? 0) + 1);
  }

  const points: IssuanceTrendPoint[] = [];
  for (let offset = countMonths - 1; offset >= 0; offset--) {
    const d = new Date(Date.UTC(refYear, refMonth - offset, 1));
    const y = d.getUTCFullYear();
    const m = d.getUTCMonth();
    const month = `${y}-${String(m + 1).padStart(2, "0")}`;
    points.push({
      month,
      label: monthNames[m],
      fullLabel: `${monthNames[m]} ${y}`,
      count: counts.get(month) ?? 0,
    });
  }

  let previousCount = 0;
  for (let offset = countMonths * 2 - 1; offset >= countMonths; offset--) {
    const d = new Date(Date.UTC(refYear, refMonth - offset, 1));
    const month = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    previousCount += counts.get(month) ?? 0;
  }
  const currentCount = points.reduce((sum, item) => sum + item.count, 0);
  const changePercent = previousCount > 0
    ? Math.round(((currentCount - previousCount) / previousCount) * 1000) / 10
    : null;

  return { points, changePercent };
}

export function Dashboard({ issue }: { issue: boolean }) {
  const router = useRouter();
  const { records, role, activity } = useAdmin();
  const [period, setPeriod] = useState<DashboardPeriod>("6m");
  const latestActivityAt = activity[0]?.at ?? "2026-12-08T12:00:00Z";
  const renderedAt = Number.isFinite(Date.parse(latestActivityAt)) ? Date.parse(latestActivityAt) + 3_600_000 : null;

  const showCertificates = canView(role, "certificates");
  const showCentres = canView(role, "centres");
  const showReports = canView(role, "reports");
  const showAudit = canView(role, "audit");

  const refDate = latestActivityAt.slice(0, 10);
  const { points: issuanceTrend, changePercent } = showCertificates
    ? buildMonthSeries(period, records.certificates.map((record) => record.date), refDate)
    : { points: null, changePercent: null };

  const programmeCounts = showCertificates
    ? Object.entries(
        records.certificates.reduce<Record<string, { name: string; total: number }>>((acc, cert) => {
          const code = cert.details.programmeCode || cert.summary;
          if (!acc[code]) acc[code] = { name: cert.summary, total: 0 };
          acc[code].total += 1;
          return acc;
        }, {}),
      )
        .map(([code, info]) => ({ code, name: info.name, total: info.total }))
        .sort((a, b) => b.total - a.total || a.code.localeCompare(b.code))
    : null;

  const approvedCentres = showCentres
    ? records.centres.filter((centre) => centre.status === "Approved").length
    : null;
  const suspendedCentres = showCentres
    ? records.centres.filter((centre) => centre.status === "Suspended").length
    : null;

  const soonDate = new Date((renderedAt ?? Date.parse("2026-12-09T12:00:00Z")) + 90 * 86_400_000).toISOString().slice(0, 10);
  const overdueCentres = showCentres
    ? records.centres.filter((centre) => {
        const vt = centre.details.validThrough;
        return centre.status === "Approved" && /^\d{4}-\d{2}-\d{2}$/.test(vt ?? "") && vt < refDate;
      }).length
    : 0;
  const expiringCentres = showCentres
    ? records.centres.filter((centre) => {
        const vt = centre.details.validThrough;
        return centre.status === "Approved" && /^\d{4}-\d{2}-\d{2}$/.test(vt ?? "") && vt >= refDate && vt <= soonDate;
      }).length
    : 0;
  const openReports = showReports
    ? records.reports.filter((report) => report.status === "Open" || report.status === "In review").length
    : null;

  const recentTraffic = demoTraffic.slice(-6);
  const trafficMatches = recentTraffic.reduce((sum, day) => sum + day.matches, 0);
  const trafficTotal = recentTraffic.reduce((sum, day) => sum + day.matches + day.other, 0);
  const verificationRate = trafficTotal > 0 ? (trafficMatches / trafficTotal) * 100 : null;
  const verificationSparkline = recentTraffic.map((day) => {
    const total = day.matches + day.other;
    return total > 0 ? Math.round((day.matches / total) * 1000) / 10 : 0;
  });

  const quickActions: OverviewQuickAction[] = [
    {
      label: canEdit(role, "certificates") ? "Issue Certificate" : "Browse Certificates",
      href: canEdit(role, "certificates") ? "/?issue=1" : "/certificates",
      icon: "certificate",
      primary: true,
      scroll: false,
    },
    {
      label: canEdit(role, "centres") ? "Add Learning Centre" : "Browse Learning Centres",
      href: canEdit(role, "centres") ? "/centres?new=1" : "/centres",
      icon: "centre",
    },
    {
      label: canEdit(role, "memberships") ? "Add Membership" : "Browse Memberships",
      href: canEdit(role, "memberships") ? "/memberships?new=1" : "/memberships",
      icon: "membership",
    },
  ];

  return <>
    <OverviewView
      onPeriodChange={setPeriod}
      data={{
        period,
        totalCertificates: showCertificates ? records.certificates.length : null,
        certificateChangePercent: changePercent,
        activeCentres: approvedCentres,
        activeCentresChangePercent: null,
        verificationSuccessRate: verificationRate,
        verificationRateChangePp: null,
        verificationSparkline,
        pendingReviews: openReports,
        pendingReviewsChangePercent: null,
        issuanceTrend,
        programmes: programmeCounts,
        approvalStatus: {
          approved: approvedCentres,
          pendingReview: null,
          rejected: null,
          suspended: suspendedCentres,
        },
        attentionItems: showCentres || showReports
          ? [
              { label: "centre approvals overdue", count: overdueCentres, href: "/centres", icon: "overdue" },
              { label: "centre approvals expiring", count: expiringCentres, href: "/centres", icon: "expiring" },
              { label: "open fraud reports to review", count: openReports ?? 0, href: "/reports", icon: "report" },
            ]
          : null,
        recentActivity: showAudit
          ? activity.slice(0, 6).map((entry) => ({
              id: entry.id,
              register: entry.reference.startsWith("FR-")
                ? "reports"
                : entry.reference.includes("/CTR/")
                  ? "centres"
                  : entry.reference.includes("/F") || entry.reference.includes("/A")
                    ? "memberships"
                    : "certificates",
              action: entry.action,
              target: entry.reference,
              targetName: entry.description,
              actor: entry.actor,
              at: entry.at,
              href: null,
            }))
          : null,
        quickActions,
        canViewAudit: showAudit,
        renderedAt,
      }}
    />
    {issue && canEdit(role, "certificates") && <DemoIssueCertificateDialog
      close={() => router.replace("/", { scroll: false })} saved={() => router.replace("/certificates")} />}
  </>;
}
