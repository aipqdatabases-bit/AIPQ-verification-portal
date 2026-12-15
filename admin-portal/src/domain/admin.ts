export type Register = "certificates" | "centres" | "memberships" | "programmes" | "reports";
export type Section = Register | "audit" | "bulk-import" | "team";
export type Tone = "blue" | "green" | "gold" | "red" | "slate";
export type Role = "Administrator" | "Certificate officer" | "Centre officer" | "Verification officer" | "Auditor";

export type Subject = {
  key: string;
  code: string;
  name: string;
  grade: string;
  credits: string;
  defaultGrade?: string;
  scale?: number;
  allowedGrades?: string[];
};

export type RecordInput = {
  reference: string;
  name: string;
  summary: string;
  date: string;
  status: string;
  details: Record<string, string>;
  subjects: Subject[];
  gradeScales?: import("./live").GradeScale[];
};

export type AdminRecord = RecordInput & { id: string };

export type AuditEntry = {
  id: string;
  action: string;
  reference: string;
  description: string;
  actor: string;
  at: string;
  tone: Tone;
};

export type Staff = { name: string; initials: string; role: Role };

export type Workspace = {
  records: Record<Register, AdminRecord[]>;
  activity: AuditEntry[];
  role: Role;
  membershipLevels?: { name: string; designation: string }[];
};

export type WorkspaceAction =
  | { type: "switch-role"; role: Role }
  | { type: "add-membership-level"; level: { name: string; designation: string } }
  | { type: "save"; register: Register; input: RecordInput; id?: string }
  | { type: "delete"; register: Exclude<Register, "reports">; id: string; confirmation: string }
  | { type: "import"; inputs: RecordInput[] };

export interface AdminRepository {
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => Workspace;
  getServerSnapshot: () => Workspace;
  execute: (action: WorkspaceAction) => Promise<void>;
}
