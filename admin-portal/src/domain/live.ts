import type { AdminRecord, Register } from "./admin";
import type { Permission } from "./access";

export type AdminUser = { email: string; role: string; roleName?: string; permissions?: Permission[]; promptPasswordChange?: boolean };
export type StaffAccount = AdminUser & { active: boolean; lastSignIn: string | null; protected?: boolean };
export type LiveRegister = Exclude<Register, "reports">;
export type VerificationType = "cert" | "centre" | "member";

export const verificationTypes = { cert: "certificates", centre: "centres", member: "memberships" } as const;

export type VerificationResult = {
  type: VerificationType;
  id: string;
  reference?: string;
  checkedAt?: string;
  isDemo?: true;
  record?: {
    status: string;
    name: string;
    progName?: string;
    progCode?: string;
    issued?: string;
    learnerRef?: string;
    centre?: string;
    level?: string;
    credits?: number;
    overallResult?: string;
    passport?: string;
    supersededBy?: string;
    revokedOn?: string;
    supersedeReason?: string;
    revokeReason?: string;
    subjects?: { code?: string | null; name: string; grade: string; credits?: number | null }[];
    loc?: string;
    since?: string;
    through?: string;
    scope?: string[];
    suspendNote?: string;
    tier?: string;
    title?: string;
    post?: string;
    inactiveNote?: string;
  };
};

export type CertificateRegisterFields = {
  learnerReference?: string | null;
  dateOfBirth?: string | null;
  passport?: string | null;
  centreName?: string | null;
  registrar?: string | null;
};
export type RegisterRow = CertificateRegisterFields & {
  reference: string; name: string; summary: string | null; date: string; status: string | null;
  qualificationLevel?: string | null;
};
export type RegisterResults = { records: RegisterRow[]; total: number; page: number; limit: number };
export type SearchResult = RegisterRow & { register: LiveRegister };
export type OverviewResult = { totals: Record<Exclude<LiveRegister, "programmes">, Record<string, number>> };
export type DashboardPeriod = "3m" | "6m" | "12m" | "all";
export type IssuanceTrendPoint = { month: string; label: string; fullLabel: string; count: number };
export type RecentActivityItem = {
  sequence: string;
  event: { actor: string; register: string; action: string; target: string; at: string; detail: Record<string, unknown> };
  targetName: string | null;
};
export type DashboardDetails = {
  issuedThisWeek: number;
  renewalsDue: number;
  overdueApprovals: number;
  outstandingPayments: number;
  totalCertificates: number;
  activeCentres: number;
  suspendedCentres: number;
  period: DashboardPeriod;
  serverTime?: string;
  programmes: { code: string; name?: string | null; total: number }[];
  issuanceTrend: IssuanceTrendPoint[];
  certificateComparison: { currentCount: number; previousCount: number; changePercent: number | null } | null;
  recentActivity: RecentActivityItem[];
};

export type GradeScale = { name: string; grades: string[] };
export type CatalogueSubject = { defaultGrade?: string; scale?: number; allowedGrades?: string[] | null; code: string | null; name: string; credits: number | null; grade?: string };
export type ProgrammeOption = { gradeScales?: GradeScale[]; reference: string; name: string; level: string | null; subjects: CatalogueSubject[]; grades: string[] };
export type CentreOption = { reference: string; name: string; status: string; scope: string[]; registrar: string | null };
export type LevelOption = { name: string; designation: string | null };
export type EditorRecord = CertificateRegisterFields & {
  reference: string;
  version: string;
  name: string;
  date?: string;
  status?: string;
  programme?: string | null;
  programmeName?: string | null;
  centre?: string | null;
  maskedIdentity?: string | null;
  overallResult?: string | null;
  gradeScale?: string[] | null;
  subjects?: CatalogueSubject[];
  grades?: string[];
  gradeScales?: GradeScale[];
  level?: string | null;
  location?: string;
  country?: string | null;
  validThrough?: string;
  scope?: string[];
  contact?: string | null;
  email?: string | null;
  admission?: string | null;
  payment?: string | null;
  title?: string;
  letters?: string;
  credential?: string | null;
  expires?: string | null;
};
export type EditorData = { record: EditorRecord | null; programmes: ProgrammeOption[]; centres: CentreOption[]; levels: LevelOption[] };
export type AuditEntry = {
  sequence: string;
  hash: string;
  event: { actor: string; register: string; action: string; target: string; at: string; detail: Record<string, unknown> };
};
export type AuditResults = { entries: AuditEntry[]; hasMore: boolean };

export function isLiveRegister(section: string): section is LiveRegister {
  return section === "programmes" || Object.values(verificationTypes).some((register) => register === section);
}

export function statusLabel(status: string) {
  if (status === "programme") return "Program";
  if (status === "programmes") return "Programs";
  return status.charAt(0).toUpperCase() + status.slice(1);
}

export function toAdminRecord(result: VerificationResult): AdminRecord | undefined {
  const { record } = result;
  if (!record) return;
  const details = {
    programmeCode: record.progCode,
    learnerReference: record.learnerRef,
    centre: record.centre,
    level: record.level,
    credits: record.credits,
    result: record.overallResult,
    maskedIdentity: record.passport,
    replacement: record.supersededBy,
    revokedOn: record.revokedOn,
    supersedeReason: record.supersedeReason,
    revokeReason: record.revokeReason,
    validThrough: record.through,
    scope: record.scope?.join("\n"),
    suspension: record.suspendNote,
    title: record.title,
    letters: record.post,
    inactive: record.inactiveNote,
  };
  return {
    id: result.id,
    reference: result.id,
    name: record.name,
    summary: record.progName ?? record.loc ?? record.tier ?? "",
    date: record.issued ?? record.since ?? "",
    status: statusLabel(record.status),
    details: Object.fromEntries(Object.entries(details).filter(([, value]) => value != null).map(([key, value]) => [key, String(value)])),
    subjects: record.subjects?.map((subject, index) => ({
      key: String(index), code: subject.code ?? "", name: subject.name, grade: subject.grade,
      credits: subject.credits == null ? "" : String(subject.credits),
    })) ?? [],
  };
}
