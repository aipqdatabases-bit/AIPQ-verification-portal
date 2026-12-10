import type { RecordInput, Register, Role, Section, Staff, Tone, Workspace } from "./admin";

type Field = {
  key: string;
  label: string;
  type?: "date" | "number" | "textarea";
  required?: boolean;
  status?: string;
};

type RegisterDefinition = {
  title: string;
  singular: string;
  description: string;
  create?: string;
  name: string;
  summary: string;
  date: string;
  reference: string;
  example: string;
  statuses: string[];
  fields: Field[];
};

export const certificatePageSize = 15;

export const registers: Record<Register, RegisterDefinition> = {
  certificates: {
    title: "Certificates",
    singular: "Certificate",
    description: "Manage issued credentials, transcript subjects and verification status.",
    create: "Issue certificate",
    name: "Learner full name",
    summary: "Programme",
    date: "Date issued",
    reference: "Certificate reference",
    example: "AIPQ/DBA/2026/0107",
    statuses: ["Valid", "Superseded", "Revoked"],
    fields: [
      { key: "programmeCode", label: "Qualification code", required: true },
      { key: "learnerReference", label: "Learner reference" },
      { key: "dateOfBirth", label: "Date of birth", type: "date" },
      { key: "passport", label: "Passport no." },
      { key: "centre", label: "Delivering centre" },
      { key: "registrar", label: "Registered by" },
      { key: "level", label: "Qualification level" },
      { key: "credits", label: "Total credits", type: "number" },
      { key: "result", label: "Overall result" },
      { key: "maskedIdentity", label: "Masked identity document" },
      { key: "replacement", label: "Replacement certificate reference", required: true, status: "Superseded" },
      { key: "revokedOn", label: "Revocation date", type: "date", required: true, status: "Revoked" },
      { key: "supersedeReason", label: "Supersession reason", type: "textarea", required: true, status: "Superseded" },
      { key: "revokeReason", label: "Revocation reason", type: "textarea", required: true, status: "Revoked" },
    ],
  },
  centres: {
    title: "Learning centres",
    singular: "Learning centre",
    description: "Manage the approval status and delivery scope of learning centres.",
    create: "Add learning centre",
    name: "Centre name",
    summary: "Location",
    date: "Approved since",
    reference: "Approval ID",
    example: "AIPQ/CTR/LK/00004",
    statuses: ["Approved", "Suspended"],
    fields: [
      { key: "validThrough", label: "Approval valid through", type: "date" },
      { key: "registrar", label: "Registrar code" },
      { key: "contact", label: "Primary contact" },
      { key: "email", label: "Email" },
      { key: "scope", label: "Delivery scope (one programme per line)", type: "textarea" },
      { key: "suspension", label: "Suspension note", type: "textarea", required: true, status: "Suspended" },
    ],
  },
  memberships: {
    title: "Memberships",
    singular: "Membership",
    description: "Manage professional designations and membership standing.",
    create: "Add member",
    name: "Member name",
    summary: "Membership level",
    date: "Member since",
    reference: "Membership number",
    example: "AIPQ/ACPM/2026/0102",
    statuses: ["Active", "Inactive"],
    fields: [
      { key: "title", label: "Professional title" },
      { key: "letters", label: "Designatory letters" },
      { key: "email", label: "Email" },
      { key: "admission", label: "Admission route" },
      { key: "centre", label: "Approved centre" },
      { key: "programme", label: "Programme" },
      { key: "credential", label: "Credential ID" },
      { key: "expires", label: "Expiry date", type: "date" },
      { key: "payment", label: "Payment status" },
      { key: "inactive", label: "Inactive status note", type: "textarea", required: true, status: "Inactive" },
    ],
  },
  programmes: {
    title: "Programmes",
    singular: "Programme",
    description: "Maintain the qualification catalogue used when issuing certificates.",
    create: "Add programme",
    name: "Programme name",
    summary: "Level",
    date: "Effective date",
    reference: "Qualification code",
    example: "DBA",
    statuses: ["Active", "Archived"],
    fields: [
      { key: "credits", label: "Total credits", type: "number" },
      { key: "grading", label: "Grade scale", type: "textarea" },
      { key: "subjectCatalogue", label: "Subjects (one per line)", type: "textarea" },
    ],
  },
  reports: {
    title: "Fraud reports",
    singular: "Fraud report",
    description: "Review reports of suspected forgery submitted to the public portal.",
    name: "Report subject",
    summary: "Reported reference",
    date: "Received",
    reference: "Report ID",
    example: "FR-2026-004",
    statuses: ["Open", "In review", "Resolved"],
    fields: [
      { key: "description", label: "Report details", type: "textarea" },
      { key: "email", label: "Reply email" },
      { key: "notes", label: "Review notes", type: "textarea" },
    ],
  },
};

const tones: Record<string, Tone> = {
  Valid: "green", Approved: "green", Active: "green", Resolved: "green",
  Superseded: "gold", Open: "gold", "In review": "blue",
  Revoked: "red", Suspended: "red", Archived: "slate", Inactive: "slate",
};

export function statusTone(status: string): Tone {
  return tones[status] ?? "slate";
}

export const staff: Staff[] = [
  { name: "Alexandra Reed", initials: "AR", role: "Administrator" },
  { name: "Michael Torres", initials: "MT", role: "Certificate officer" },
  { name: "Lena Okafor", initials: "LO", role: "Centre officer" },
  { name: "Jasmine Patel", initials: "JP", role: "Verification officer" },
  { name: "Robert Hale", initials: "RH", role: "Auditor" },
];

const readAccess: Record<Role, Section[]> = {
  Administrator: ["certificates", "centres", "memberships", "programmes", "reports", "audit", "bulk-import", "team"],
  "Certificate officer": ["certificates", "memberships", "programmes", "bulk-import"],
  "Centre officer": ["centres"],
  "Verification officer": ["certificates", "centres", "memberships", "reports"],
  Auditor: ["audit"],
};

export function canView(role: Role, section: Section) {
  return readAccess[role].includes(section);
}

export function canEdit(role: Role, register: Register) {
  return role === "Administrator"
    || (role === "Certificate officer" && (register === "certificates" || register === "memberships"))
    || (role === "Centre officer" && register === "centres");
}

export function nextIdentifier(prefix: string, existing: string[], width: number) {
  let highest = BigInt(0);
  for (const identifier of existing) {
    if (!identifier.startsWith(prefix)) continue;
    const suffix = identifier.slice(prefix.length);
    if (/^\d+$/.test(suffix) && BigInt(suffix) > highest) highest = BigInt(suffix);
  }
  return prefix + (highest + BigInt(1)).toString().padStart(width, "0");
}

export function validateRecord(workspace: Workspace, register: Register, input: RecordInput, id?: string) {
  const definition = registers[register];
  if (!input.reference || !input.name || !input.summary || !input.date) return "Complete all required fields.";
  if (input.reference.length > 120 || input.name.length > 200 || input.summary.length > 200) {
    return "The reference, name or description is too long.";
  }
  const date = new Date(input.date);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date) || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== input.date) {
    return "Enter a valid date in YYYY-MM-DD format.";
  }
  if (register === "certificates" && (!id || input.reference.includes("/"))) {
    const parts = /^AIPQ\/[A-Z0-9]+\/(\d{4})\/\d+$/.exec(input.reference);
    if (!parts || parts[1] !== input.date.slice(0, 4)) {
      return "Use AIPQ/PROGRAMME/YEAR/SEQUENCE with the issue year.";
    }
  }
  if (!id && register === "centres" && !/^AIPQ\/CTR\/[A-Z]{2}\/(?!00000)\d{5}$/.test(input.reference)) {
    return "Use AIPQ/CTR/COUNTRY/SEQUENCE with a two-letter country code and a nonzero five-digit sequence.";
  }
  if (!id && register === "memberships" && !/^AIPQ\/[FA][A-Z0-9]+\/\d{4}\/\d+$/.test(input.reference)) {
    return "Use AIPQ/DESIGNATION/YEAR/SEQUENCE with a designation beginning in F or A.";
  }
  if (!definition.statuses.includes(input.status)) return "Choose a valid register status.";
  if (workspace.records[register].some((record) => record.id !== id && record.reference.toUpperCase() === input.reference.toUpperCase())) {
    return "This reference already exists in the register.";
  }
  if (definition.fields.some((field) => field.required && (!field.status || field.status === input.status) && !input.details[field.key])) {
    return "Complete all required details for this status.";
  }
  if (register === "certificates" && input.status === "Superseded") {
    const replacement = workspace.records.certificates.find((record) => record.reference === input.details.replacement.toUpperCase());
    if (!replacement || replacement.id === id || replacement.status !== "Valid") return "Enter the reference of a different, valid certificate.";
  }
  if (register === "certificates" && input.details.maskedIdentity && !/[*•]/.test(input.details.maskedIdentity)) {
    return "Use a masked identity document number with an asterisk or bullet.";
  }
  if (register === "centres" && input.details.validThrough && input.details.validThrough < input.date) {
    return "The approval end date must be on or after the approval start date.";
  }
  if (input.subjects.some((subject) => !subject.name.trim() || (register !== "programmes" && !subject.grade.trim()))) {
    return "Enter a name and grade for every transcript subject.";
  }
  const subjectCodes = input.subjects.map((subject) => subject.code.trim().toUpperCase()).filter(Boolean);
  if (new Set(subjectCodes).size !== subjectCodes.length) return "Use unique codes for transcript subjects.";
}
