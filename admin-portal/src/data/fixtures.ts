import type { AdminRecord, Register, Workspace } from "@/domain/admin";

export const defaultMembershipLevels = [{ name: "Fellow Member", designation: "FM" }, { name: "Associate Member", designation: "AM" }];

function record(reference: string, name: string, summary: string, date: string, status: string, details: Record<string, string> = {}): AdminRecord {
  return { id: reference, reference, name, summary, date, status, details, subjects: [] };
}

const programmes = [
  record("DBA", "Diploma in Business Administration", "Level 5", "2025-01-08", "Active", { credits: "120", grading: "Distinction, Merit, Pass" }),
  record("DIT", "Diploma in Information Technology", "Level 5", "2025-01-08", "Active", { credits: "120" }),
  record("DHM", "Diploma in Healthcare Management", "Level 5", "2025-03-10", "Active", { credits: "120" }),
  record("DAF", "Diploma in Accounting & Finance", "Level 5", "2025-06-01", "Active", { credits: "120" }),
];

const certificateRows = [
  ["DBA", "2026-12-08", "0106", "Amelia Carter", "Valid"],
  ["DIT", "2026-12-06", "0205", "Daniel Park", "Valid"],
  ["DHM", "2026-12-05", "0128", "Priya Fernando", "Valid"],
  ["DAF", "2026-12-02", "0042", "Sofia Bennett", "Valid"],
  ["DHM", "2026-11-28", "0127", "Micah Brooks", "Superseded"],
  ["DIT", "2026-11-25", "0098", "Gabriel Morgan", "Revoked"],
  ["DBA", "2026-11-22", "0105", "Naomi Laurent", "Valid"],
  ["DAF", "2026-11-20", "0041", "Dylan Clarke", "Valid"],
  ["DIT", "2026-11-18", "0097", "Samira Ali", "Valid"],
  ["DHM", "2026-11-14", "0126", "Eva Wilson", "Valid"],
  ["DAF", "2026-11-09", "0039", "Nina Rose", "Valid"],
  ["DBA", "2026-11-04", "0104", "Leo Martín", "Valid"],
];

const certificates = certificateRows.map(([code, date, sequence, name, status]) => record(
  `AIPQ/${code}/2026/${sequence}`, name, programmes.find((programme) => programme.reference === code)!.name,
  date, status, {
    programmeCode: code,
    level: "Level 5",
    credits: "120",
    centre: "Westbridge Institute",
    ...(status === "Superseded" && { replacement: "AIPQ/DHM/2026/0128", supersedeReason: "Award reissued after a register correction." }),
    ...(status === "Revoked" && { revokedOn: "2026-12-03", revokeReason: "Withdrawn following a register review." }),
  },
));
certificates[0].subjects = [
  { key: "bus-01", code: "BUS101", name: "Principles of Management", grade: "Distinction", credits: "20" },
  { key: "bus-02", code: "BUS102", name: "Business Finance", grade: "Merit", credits: "20" },
];

const records: Record<Register, AdminRecord[]> = {
  certificates,
  programmes,
  centres: [
    record("AIPQ/CTR/US/00001", "Westbridge Institute", "Boston, United States", "2024-05-09", "Approved", { validThrough: "2027-05-09", scope: "Business Administration\nInformation Technology" }),
    record("AIPQ/CTR/LK/00002", "Harbour Professional Academy", "Colombo, Sri Lanka", "2025-02-18", "Approved", { validThrough: "2027-02-18", scope: "Accounting & Finance" }),
    record("AIPQ/CTR/GB/00003", "Northfield Learning Centre", "Manchester, United Kingdom", "2025-08-20", "Suspended", { validThrough: "2027-08-20", suspension: "Approval review pending." }),
  ],
  memberships: [
    record("AIPQ/FCPM/2026/0101", "Iris Ahmed", "Fellow", "2026-11-08", "Active", { letters: "FCPM", title: "Certified Professional Manager" }),
    record("AIPQ/ACPM/2026/0102", "Julian Silva", "Associate", "2026-09-15", "Active", { letters: "ACPM" }),
    record("AIPQ/ACPM/2025/0091", "Alina James", "Associate", "2025-04-21", "Inactive", { letters: "ACPM", inactive: "Membership lapsed." }),
  ],
  reports: [
    record("FR-2026-004", "Certificate reference mismatch", "AIPQ/DBA/2026/0910", "2026-12-08", "Open", { description: "A verifier reported a reference that did not return a match.", email: "verifier@example.com" }),
    record("FR-2026-003", "Questionable centre approval", "AIPQ/CTR/GB/00003", "2026-12-04", "In review", { description: "The centre continued to display its approval notice.", notes: "Centre officer reviewing." }),
  ],
};

export const demoWorkspace: Workspace = {
  role: "Administrator",
  records,
  activity: [
    { id: "a4", action: "Certificate issued", description: "Amelia Carter added to the certificate register.", reference: "AIPQ/DBA/2026/0106", actor: "Alexandra Reed", at: "2026-12-08T08:14:00Z", tone: "green" },
    { id: "a3", action: "Fraud report received", description: "Certificate reference mismatch.", reference: "FR-2026-004", actor: "Public portal", at: "2026-12-08T07:32:00Z", tone: "gold" },
    { id: "a2", action: "Certificate issued", description: "Daniel Park added to the certificate register.", reference: "AIPQ/DIT/2026/0205", actor: "Michael Torres", at: "2026-12-06T09:00:00Z", tone: "green" },
    { id: "a1", action: "Certificate revoked", description: "Withdrawn following a register review.", reference: "AIPQ/DIT/2026/0098", actor: "Alexandra Reed", at: "2026-12-03T10:45:00Z", tone: "red" },
  ],
};

export const demoTraffic = [
  { date: "2026-11-25", matches: 14, other: 5 }, { date: "2026-11-26", matches: 27, other: 7 },
  { date: "2026-11-27", matches: 31, other: 6 }, { date: "2026-11-28", matches: 15, other: 4 },
  { date: "2026-11-29", matches: 22, other: 7 }, { date: "2026-11-30", matches: 19, other: 4 },
  { date: "2026-12-01", matches: 38, other: 9 }, { date: "2026-12-02", matches: 32, other: 9 },
  { date: "2026-12-03", matches: 42, other: 12 }, { date: "2026-12-04", matches: 23, other: 8 },
  { date: "2026-12-05", matches: 35, other: 7 }, { date: "2026-12-06", matches: 49, other: 10 },
  { date: "2026-12-07", matches: 43, other: 10 }, { date: "2026-12-08", matches: 54, other: 8 },
];
