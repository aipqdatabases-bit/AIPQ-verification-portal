export const resultsColumns = ["#", "Certificate Number", "Student Name", "Certificate Name", "Subject", "Grade", "Date of Award"];
export const summaryColumns = ["#", "Certificate Number", "Student Name", "Certificate Name", "No. of Subjects", "Overall Result", "Date of Award"];

export type WorkbookCertificate = {
  reference: string;
  name: string;
  qualification: string;
  date: string;
  overallResult: string | null;
  subjects: { name: string; grade: string | null }[];
};

export const excelContentType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export async function createWorkbook() {
  const { Workbook } = await import("exceljs");
  return new Workbook();
}

export function addWorkbookSheet(workbook: Awaited<ReturnType<typeof createWorkbook>>, name: string, headings: string[], rows: (string | number)[][]) {
  const sheet = workbook.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }] });
  sheet.addRows([headings, ...rows]);
  sheet.columns.forEach((column, index) => {
    const width = rows.reduce((max, row) => Math.max(max, String(row[index] ?? "").length + 2), headings[index].length + 4);
    column.width = Math.min(64, Math.max(9, width));
    column.alignment = { vertical: "middle", wrapText: true };
  });
  sheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  sheet.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF10213A" } };
  return sheet;
}

const awardMonth = new Intl.DateTimeFormat("en", { timeZone: "UTC", month: "long" });
function awardDate(iso: string) {
  const date = new Date(iso);
  if (!Number.isFinite(+date)) return iso;
  const day = date.getUTCDate();
  const suffix = day >= 11 && day <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[day % 10] ?? "th";
  return `${day}${suffix} ${awardMonth.format(date)} ${date.getUTCFullYear()}`;
}

export async function certificateWorkbook(certificates: WorkbookCertificate[]) {
  const workbook = await createWorkbook();
  const results: (string | number)[][] = [];
  const summary: (string | number)[][] = [];
  const groups: { first: number; last: number }[] = [];
  for (const certificate of certificates) {
    const { reference, name, qualification, subjects, overallResult } = certificate;
    const date = awardDate(certificate.date);
    const first = results.length + 2;
    // A certificate without a transcript still needs a Results row to pair with its summary.
    const lines = subjects.length ? subjects : [{ name: "", grade: "" }];
    lines.forEach((subject, index) => {
      results.push([results.length + 1, ...(index === 0 ? [reference, name, qualification] : ["", "", ""]),
        subject.name, subject.grade ?? "", index === 0 ? date : ""]);
    });
    groups.push({ first, last: results.length + 1 });
    summary.push([summary.length + 1, reference, name, qualification, subjects.length, overallResult ?? "", date]);
  }
  const sheet = addWorkbookSheet(workbook, "Results", resultsColumns, results);
  for (const { first, last } of groups) {
    if (first === last) continue;
    for (const column of ["B", "C", "D", "G"]) sheet.mergeCells(`${column}${first}:${column}${last}`);
  }
  addWorkbookSheet(workbook, "Certificate Summary", summaryColumns, summary);
  return new Uint8Array(await workbook.xlsx.writeBuffer());
}
