import type { AdminRecord, Register } from "./admin";

export type AdminUser = { email: string; role: "admin" | "staff" };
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

export type RegisterRow = { reference: string; name: string; summary: string | null; date: string; status: string | null };
export type RegisterResults = { records: RegisterRow[]; total: number; page: number; limit: number };
export type SearchResult = RegisterRow & { register: LiveRegister };
export type OverviewResult = { totals: Record<Exclude<LiveRegister, "programmes">, Record<string, number>> };

export function isLiveRegister(section: string): section is LiveRegister {
  return section === "programmes" || Object.values(verificationTypes).some((register) => register === section);
}

export function statusLabel(status: string) {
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
