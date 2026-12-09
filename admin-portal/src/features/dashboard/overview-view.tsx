import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Award,
  BarChart3,
  BookOpen,
  Building2,
  Calendar,
  ChevronRight,
  Clock,
  CreditCard,
  FileWarning,
  Hourglass,
  Landmark,
  PieChart,
  ShieldCheck,
  UserRoundCog,
  Users,
  Zap,
} from "lucide-react";
import { formatDate } from "@/components/dates";
import type { DashboardPeriod, IssuanceTrendPoint } from "@/domain/live";
import { IssuanceTrendChart } from "./issuance-trend-chart";
import { PeriodSelector } from "./period-selector";

export type OverviewQuickAction = {
  label: string;
  href: string;
  icon: "certificate" | "centre" | "membership";
  primary?: boolean;
  scroll?: boolean;
};

export type OverviewAttentionItem = {
  label: string;
  count: number;
  href: string;
  icon: "overdue" | "expiring" | "payment" | "report";
};

export type OverviewActivityRow = {
  id: string;
  register: string;
  action: string;
  target: string;
  targetName?: string | null;
  actor: string;
  at: string;
  href?: string | null;
};

export type OverviewViewData = {
  period: DashboardPeriod;
  totalCertificates: number | null;
  certificateChangePercent: number | null;
  activeCentres: number | null;
  activeCentresChangePercent: number | null;
  verificationSuccessRate: number | null;
  verificationRateChangePp: number | null;
  verificationSparkline: number[] | null;
  pendingReviews: number | null;
  pendingReviewsChangePercent: number | null;
  issuanceTrend: IssuanceTrendPoint[] | null;
  programmes: { code: string; name?: string | null; total: number }[] | null;
  approvalStatus: {
    approved: number | null;
    pendingReview: number | null;
    rejected: number | null;
    suspended: number | null;
  };
  attentionItems: OverviewAttentionItem[] | null;
  recentActivity: OverviewActivityRow[] | null;
  quickActions: OverviewQuickAction[];
  canViewAudit: boolean;
  renderedAt: number | null;
};

const periodDescriptions: Record<DashboardPeriod, string> = {
  "3m": "Monthly certificates issued (last 3 months)",
  "6m": "Monthly certificates issued (last 6 months)",
  "12m": "Monthly certificates issued (last 12 months)",
  all: "Monthly certificates issued (all recorded months)",
};

const donutPalette = ["#17335c", "#5e93d1", "#e8c47c", "#abc6e3", "#dfe5ee"];

function MiniSparkline({
  values,
  stroke,
  fill,
}: {
  values: number[];
  stroke: string;
  fill: string;
}) {
  if (values.length < 2) return null;
  const width = 94;
  const height = 32;
  const padY = 4;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min;

  const coords = values.map((val, index) => {
    const x = (index / (values.length - 1)) * width;
    const y = span === 0
      ? height - 7
      : height - padY - ((val - min) / span) * (height - padY * 2);
    return { x, y };
  });

  const line = coords
    .map((point, index) => `${index === 0 ? "M" : "L"} ${point.x.toFixed(1)} ${point.y.toFixed(1)}`)
    .join(" ");
  const area = `${line} L ${width} ${height} L 0 ${height} Z`;

  return (
    <svg className="kpi-sparkline" viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      <path d={area} fill={fill} />
      <path d={line} fill="none" stroke={stroke} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function DeltaReadout({
  value,
  suffix = "%",
  unavailableLabel = "Data not available",
}: {
  value: number | null;
  suffix?: string;
  unavailableLabel?: string;
}) {
  if (value === null) {
    return <span className="kpi-unavailable-sub">{unavailableLabel}</span>;
  }
  const positive = value >= 0;
  const formatted = `${positive ? "+" : ""}${value.toFixed(1)}${suffix}`;
  return (
    <span className={`kpi-delta ${positive ? "is-up" : "is-down"}`}>
      <span aria-hidden="true">{positive ? "▲" : "▼"}</span> {formatted}
    </span>
  );
}

function formatRelativeTime(iso: string, nowMs: number | null) {
  if (nowMs === null) {
    return /^\d{4}-\d{2}-\d{2}/.test(iso) ? formatDate(iso.slice(0, 10)) : iso;
  }
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return iso;
  const diffSeconds = Math.max(0, Math.floor((nowMs - parsed) / 1000));
  if (diffSeconds < 60) return "Just now";
  const mins = Math.floor(diffSeconds / 60);
  if (mins < 60) return `${mins} ${mins === 1 ? "minute" : "minutes"} ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} ${hours === 1 ? "hour" : "hours"} ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} ${days === 1 ? "day" : "days"} ago`;
  return /^\d{4}-\d{2}-\d{2}/.test(iso) ? formatDate(iso.slice(0, 10)) : iso;
}

function activityIcon(register: string) {
  switch (register) {
    case "certificates":
      return Award;
    case "centres":
      return Building2;
    case "memberships":
      return Users;
    case "programmes":
      return BookOpen;
    case "reports":
      return AlertTriangle;
    default:
      return UserRoundCog;
  }
}

function ActionIcon({ icon }: { icon: OverviewQuickAction["icon"] }) {
  if (icon === "certificate") return <Award size={17} aria-hidden="true" />;
  if (icon === "centre") return <Landmark size={17} aria-hidden="true" />;
  return <Users size={17} aria-hidden="true" />;
}

function AttentionIcon({ icon }: { icon: OverviewAttentionItem["icon"] }) {
  if (icon === "overdue") return <FileWarning size={16} aria-hidden="true" />;
  if (icon === "expiring") return <Calendar size={16} aria-hidden="true" />;
  if (icon === "payment") return <CreditCard size={16} aria-hidden="true" />;
  return <AlertTriangle size={16} aria-hidden="true" />;
}

export function OverviewView({
  data,
  onPeriodChange,
}: {
  data: OverviewViewData;
  onPeriodChange?: (next: DashboardPeriod) => void;
}) {
  const certSparkline = data.issuanceTrend && data.issuanceTrend.length >= 2
    ? data.issuanceTrend.map((point) => point.count)
    : null;

  // Programme distribution slices (Top 4 + Other)
  const programmeList = data.programmes;
  const totalForDonut = programmeList
    ? (data.totalCertificates ?? programmeList.reduce((sum, item) => sum + item.total, 0))
    : 0;
  const slices = (() => {
    if (!programmeList || programmeList.length === 0 || totalForDonut <= 0) return [];
    const top = programmeList.slice(0, 4).map((item, index) => ({
      code: item.code,
      name: item.name ?? item.code,
      total: item.total,
      percent: (item.total / totalForDonut) * 100,
      color: donutPalette[index],
      href: `/certificates?programme=${encodeURIComponent(item.code)}`,
    }));
    const topSum = top.reduce((sum, item) => sum + item.total, 0);
    const otherTotal = Math.max(0, totalForDonut - topSum);
    if (otherTotal > 0) {
      top.push({
        code: "Other",
        name: "Other programmes",
        total: otherTotal,
        percent: (otherTotal / totalForDonut) * 100,
        color: donutPalette[4],
        href: "/certificates",
      });
    }
    return top;
  })();

  const donutRadius = 56;
  const donutCircumference = 2 * Math.PI * donutRadius;

  // Approval status calculations
  const { approved, pendingReview, rejected, suspended } = data.approvalStatus;
  const knownCentreTotal = approved !== null && suspended !== null
    ? approved + suspended + (pendingReview ?? 0) + (rejected ?? 0)
    : null;
  const approvedPercent = knownCentreTotal && knownCentreTotal > 0 && approved !== null
    ? Math.round((approved / knownCentreTotal) * 100)
    : null;
  const ringRadius = 46;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = approvedPercent !== null
    ? ringCircumference * (1 - approvedPercent / 100)
    : ringCircumference;

  // Attention needed badge count
  const alertCategories = data.attentionItems
    ? data.attentionItems.filter((item) => item.count > 0).length
    : null;

  return (
    <div className="overview-page">
      <div className="overview-header">
        <div>
          <h1>Administration Overview</h1>
          <p>A comprehensive view of verification, registrations, and operational activity across AIPQ.</p>
        </div>
        <PeriodSelector value={data.period} onChange={onPeriodChange} />
      </div>

      {/* Row 1: 4 KPI Cards */}
      <div className="kpi-grid">
        <Link href="/certificates" className="panel kpi-card" prefetch={false}>
          <div className="kpi-top">
            <span className="kpi-icon tone-blue"><Award size={18} aria-hidden="true" /></span>
            <div className="kpi-head-text">
              <span className="kpi-label">Total Certificates Issued</span>
              {data.totalCertificates !== null ? (
                <strong className="kpi-value">{data.totalCertificates.toLocaleString("en-GB")}</strong>
              ) : (
                <span className="kpi-unavailable-value">Data not available</span>
              )}
            </div>
          </div>
          <div className="kpi-bottom">
            <DeltaReadout value={data.certificateChangePercent} />
            {certSparkline && (
              <MiniSparkline values={certSparkline} stroke="#2c67ac" fill="rgba(79, 131, 196, 0.16)" />
            )}
          </div>
        </Link>

        <Link href="/centres?status=approved" className="panel kpi-card" prefetch={false}>
          <div className="kpi-top">
            <span className="kpi-icon tone-gold"><Landmark size={18} aria-hidden="true" /></span>
            <div className="kpi-head-text">
              <span className="kpi-label">Active Learning Centres</span>
              {data.activeCentres !== null ? (
                <strong className="kpi-value">{data.activeCentres.toLocaleString("en-GB")}</strong>
              ) : (
                <span className="kpi-unavailable-value">Data not available</span>
              )}
            </div>
          </div>
          <div className="kpi-bottom">
            <DeltaReadout value={data.activeCentresChangePercent} />
          </div>
        </Link>

        <div className="panel kpi-card">
          <div className="kpi-top">
            <span className="kpi-icon tone-green"><ShieldCheck size={18} aria-hidden="true" /></span>
            <div className="kpi-head-text">
              <span className="kpi-label">Verification Success Rate</span>
              {data.verificationSuccessRate !== null ? (
                <strong className="kpi-value">{data.verificationSuccessRate.toFixed(1)}%</strong>
              ) : (
                <span className="kpi-unavailable-value">Data not available</span>
              )}
            </div>
          </div>
          {data.verificationSuccessRate !== null && (
            <div className="kpi-bottom">
              <DeltaReadout value={data.verificationRateChangePp} suffix=" pp" />
              {data.verificationSparkline && (
                <MiniSparkline values={data.verificationSparkline} stroke="#2f8556" fill="rgba(47, 133, 86, 0.14)" />
              )}
            </div>
          )}
        </div>

        <div className="panel kpi-card">
          <div className="kpi-top">
            <span className="kpi-icon tone-red"><Hourglass size={18} aria-hidden="true" /></span>
            <div className="kpi-head-text">
              <span className="kpi-label">Pending Reviews</span>
              {data.pendingReviews !== null ? (
                <strong className="kpi-value">{data.pendingReviews.toLocaleString("en-GB")}</strong>
              ) : (
                <span className="kpi-unavailable-value">Data not available</span>
              )}
            </div>
          </div>
          {data.pendingReviews !== null && (
            <div className="kpi-bottom">
              <DeltaReadout value={data.pendingReviewsChangePercent} />
            </div>
          )}
        </div>
      </div>

      {/* Row 2: Issuance Trend + Programme Distribution + Quick Actions */}
      <div className="bento-mid-grid">
        <section className="panel bento-card" aria-labelledby="issuance-trend-heading">
          <div className="bento-card-head">
            <span className="bento-head-icon tone-gold"><BarChart3 size={18} aria-hidden="true" /></span>
            <div>
              <h2 id="issuance-trend-heading">Certificate Issuance Trend</h2>
              <p>{periodDescriptions[data.period]}</p>
            </div>
          </div>
          <IssuanceTrendChart points={data.issuanceTrend} />
        </section>

        <section className="panel bento-card" aria-labelledby="programme-dist-heading">
          <div className="bento-card-head">
            <span className="bento-head-icon tone-gold"><PieChart size={18} aria-hidden="true" /></span>
            <div>
              <h2 id="programme-dist-heading">Programme Distribution</h2>
              <p>Share of certificates issued by programme</p>
            </div>
          </div>
          {!programmeList ? (
            <div className="dash-unavailable-box">Data not available</div>
          ) : slices.length === 0 ? (
            <div className="donut-layout">
              <div className="donut-graphic">
                <svg viewBox="0 0 156 156" className="donut-svg" role="img" aria-label="0 certificates issued">
                  <circle cx="78" cy="78" r={donutRadius} fill="none" stroke="#e9edf4" strokeWidth="20" />
                </svg>
                <div className="donut-center">
                  <strong>0</strong>
                  <span>Certificates</span>
                </div>
              </div>
              <div className="dash-unavailable-inline">Data not available</div>
            </div>
          ) : (
            <div className="donut-layout">
              <div className="donut-graphic">
                <svg
                  viewBox="0 0 156 156"
                  className="donut-svg"
                  role="img"
                  aria-label={`Programme share across ${totalForDonut.toLocaleString("en-GB")} certificates`}
                >
                  <circle cx="78" cy="78" r={donutRadius} fill="none" stroke="#eef2f6" strokeWidth="20" />
                  {(() => {
                    let offset = 0;
                    return slices.map((slice) => {
                      const segmentLength = (slice.total / totalForDonut) * donutCircumference;
                      const gap = slices.length > 1 ? 2 : 0;
                      const dash = Math.max(0, segmentLength - gap);
                      const strokeDashoffset = -offset;
                      offset += segmentLength;
                      return (
                        <circle
                          key={slice.code}
                          cx="78"
                          cy="78"
                          r={donutRadius}
                          fill="none"
                          stroke={slice.color}
                          strokeWidth="20"
                          strokeDasharray={`${dash} ${donutCircumference - dash}`}
                          strokeDashoffset={strokeDashoffset}
                          transform="rotate(-90 78 78)"
                        />
                      );
                    });
                  })()}
                </svg>
                <div className="donut-center">
                  <strong>{totalForDonut.toLocaleString("en-GB")}</strong>
                  <span>Certificates</span>
                </div>
              </div>
              <ul className="donut-legend">
                {slices.map((slice) => (
                  <li key={slice.code}>
                    <Link href={slice.href} className="donut-legend-link" prefetch={false} title={`${slice.name} (${slice.total.toLocaleString("en-GB")})`}>
                      <span className="donut-dot" style={{ backgroundColor: slice.color }} aria-hidden="true" />
                      <span className="donut-code">{slice.code}</span>
                      <span className="donut-pct">{slice.percent.toFixed(1)}%</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        <section className="panel bento-card quick-actions-card" aria-labelledby="quick-actions-heading">
          <div className="bento-card-head">
            <span className="bento-head-icon tone-gold"><Zap size={18} aria-hidden="true" /></span>
            <div>
              <h2 id="quick-actions-heading">Quick Actions</h2>
            </div>
          </div>
          <div className="quick-actions-stack">
            {data.quickActions.map((action) => (
              <Link
                key={action.label}
                href={action.href}
                prefetch={false}
                scroll={action.scroll}
                className={`quick-action-btn ${action.primary ? "is-primary" : "is-secondary"}`}
              >
                <span className={`quick-action-icon icon-${action.icon}`}>
                  <ActionIcon icon={action.icon} />
                </span>
                <span className="quick-action-label">{action.label}</span>
                <ArrowRight size={15} className="quick-action-arrow" aria-hidden="true" />
              </Link>
            ))}
          </div>
        </section>
      </div>

      {/* Row 3: Approval Status + Attention Needed */}
      <div className="bento-bottom-grid">
        <section className="panel bento-card" aria-labelledby="approval-status-heading">
          <div className="bento-card-head">
            <span className="bento-head-icon tone-gold"><ShieldCheck size={18} aria-hidden="true" /></span>
            <div>
              <h2 id="approval-status-heading">Approval Status</h2>
              <p>Learning centres and key registrations</p>
            </div>
          </div>

          <div className="approval-layout">
            <div className="approval-ring-wrap">
              <svg viewBox="0 0 116 116" className="approval-ring-svg" role="img" aria-label={approvedPercent !== null ? `${approvedPercent}% approved` : "Approval rate data not available"}>
                <circle cx="58" cy="58" r={ringRadius} fill="none" stroke="#e9edf4" strokeWidth="10" />
                {approvedPercent !== null && (
                  <circle
                    cx="58"
                    cy="58"
                    r={ringRadius}
                    fill="none"
                    stroke="#439763"
                    strokeWidth="10"
                    strokeLinecap="round"
                    strokeDasharray={ringCircumference}
                    strokeDashoffset={ringOffset}
                    transform="rotate(-90 58 58)"
                  />
                )}
              </svg>
              <div className="approval-ring-center">
                {approvedPercent !== null ? (
                  <>
                    <strong>{approvedPercent}%</strong>
                    <span>Approved</span>
                  </>
                ) : (
                  <span className="ring-unavailable">Data not available</span>
                )}
              </div>
            </div>

            <ul className="approval-breakdown">
              <li>
                <span className="approval-label"><i className="dot-green" aria-hidden="true" /> Approved</span>
                {approved !== null ? (
                  <Link href="/centres?status=approved" className="approval-count-link" prefetch={false}>
                    {approved.toLocaleString("en-GB")}
                  </Link>
                ) : (
                  <span className="approval-unavailable">Data not available</span>
                )}
              </li>
              <li>
                <span className="approval-label"><i className="dot-amber" aria-hidden="true" /> Pending Review</span>
                {pendingReview !== null ? (
                  <strong className="approval-count">{pendingReview.toLocaleString("en-GB")}</strong>
                ) : (
                  <span className="approval-unavailable">Data not available</span>
                )}
              </li>
              <li>
                <span className="approval-label"><i className="dot-red" aria-hidden="true" /> Rejected</span>
                {rejected !== null ? (
                  <strong className="approval-count">{rejected.toLocaleString("en-GB")}</strong>
                ) : (
                  <span className="approval-unavailable">Data not available</span>
                )}
              </li>
              <li>
                <span className="approval-label"><i className="dot-slate" aria-hidden="true" /> Suspended</span>
                {suspended !== null ? (
                  <Link href="/centres?status=suspended" className="approval-count-link" prefetch={false}>
                    {suspended.toLocaleString("en-GB")}
                  </Link>
                ) : (
                  <span className="approval-unavailable">Data not available</span>
                )}
              </li>
            </ul>
          </div>
        </section>

        <section className="panel bento-card" id="attention-needed" aria-labelledby="attention-heading">
          <div className="bento-card-head">
            <span className="bento-head-icon tone-gold"><AlertTriangle size={18} aria-hidden="true" /></span>
            <div className="attention-title-row">
              <h2 id="attention-heading">Attention Needed</h2>
              {alertCategories !== null && (
                <span className="attention-badge" aria-label={`${alertCategories} active alert types`}>
                  {alertCategories}
                </span>
              )}
            </div>
          </div>

          {!data.attentionItems ? (
            <div className="dash-unavailable-box">Data not available</div>
          ) : (
            <div className="attention-list">
              {data.attentionItems.map((item) => (
                <Link
                  key={item.label}
                  href={item.href}
                  prefetch={false}
                  className={`attention-row${item.count > 0 ? " has-alert" : ""}`}
                >
                  <span className="attention-row-icon"><AttentionIcon icon={item.icon} /></span>
                  <span className="attention-row-text">
                    <strong>{item.count.toLocaleString("en-GB")}</strong> {item.label}
                  </span>
                  <ChevronRight size={15} className="attention-row-chevron" aria-hidden="true" />
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Row 4: Recent Activity */}
      <section className="panel bento-card activity-card" aria-labelledby="recent-activity-heading">
        <div className="bento-card-head activity-card-head">
          <div className="activity-head-left">
            <span className="bento-head-icon tone-gold"><Clock size={18} aria-hidden="true" /></span>
            <h2 id="recent-activity-heading">Recent Activity</h2>
          </div>
          {data.canViewAudit && (
            <Link href="/audit" className="activity-view-all" prefetch={false}>
              View all activity <ArrowRight size={14} aria-hidden="true" />
            </Link>
          )}
        </div>

        {data.recentActivity === null ? (
          <div className="dash-unavailable-box compact">Data not available</div>
        ) : data.recentActivity.length === 0 ? (
          <div className="dash-unavailable-box compact">Data not available</div>
        ) : (
          <ul className="recent-activity-list">
            {data.recentActivity.map((item) => {
              const Icon = activityIcon(item.register);
              return (
                <li key={item.id} className="recent-activity-row">
                  <div className="recent-activity-action">
                    <span className="recent-activity-icon"><Icon size={16} aria-hidden="true" /></span>
                    <strong>{item.action}</strong>
                  </div>
                  <div className="recent-activity-detail">
                    {item.href ? (
                      <Link href={item.href} className="record-link" prefetch={false}>
                        {item.target}
                      </Link>
                    ) : (
                      <span className="recent-target-text">{item.target}</span>
                    )}
                    {item.targetName && (
                      <span className="recent-target-name">
                        {item.register === "certificates" ? `to ${item.targetName}` : item.targetName}
                      </span>
                    )}
                    {!item.targetName && item.actor && item.actor !== item.target && (
                      <span className="recent-target-name">by {item.actor}</span>
                    )}
                  </div>
                  <time className="recent-activity-time" dateTime={item.at} title={item.at}>
                    {formatRelativeTime(item.at, data.renderedAt)}
                  </time>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
