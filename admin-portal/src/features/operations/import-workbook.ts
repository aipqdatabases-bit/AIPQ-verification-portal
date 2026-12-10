import { parseCsv } from "./csv";

const resultsColumns = ["#", "Certificate Number", "Student Name", "Certificate Name", "Subject", "Grade", "Date of Award"];
const summaryColumns = ["#", "Certificate Number", "Student Name", "Certificate Name", "No. of Subjects", "Overall Result", "Date of Award"];
const centreColumns = ["Centre ID", "Centre Name", "City", "State", "Country", "Country Code", "Registrar Code", "Primary Contact", "Email", "Approved Programmes"];
const memberColumns = ["Membership Number", "Full Name", "Membership Level / Tier", "Membership Title", "Designatory Letters", "Email", "Admission Route", "Approved Centre", "Programme", "Credential ID", "Activation Date", "Expiry Date", "Payment Status"];

export const importRegisters = {
  certificates: { label: "Certificates", sheet: "Results" },
  centres: { label: "Learning centres", sheet: "Learning Centres" },
  memberships: { label: "Memberships", sheet: "Memberships" },
};

export type ImportRegister = keyof typeof importRegisters;
export type BatchRow = {
  line: number;
  name: string;
  reference?: string;
  problem?: string;
  [key: string]: unknown;
};

type SheetRow = { line: number; cells: string[] };
const normalize = (value: string) => value.trim().toLowerCase();
const months = "january february march april may june july august september october november december".split(" ");

function dateText(value: string) {
  const parts = /^(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]+)\s+(\d{4})$/i.exec(value);
  if (!parts) return value;
  const month = months.indexOf(normalize(parts[2])) + 1;
  return month ? [parts[3], String(month).padStart(2, "0"), parts[1].padStart(2, "0")].join("-") : value;
}

function dataRows(rows: SheetRow[], columns: string[]) {
  const header = rows[0]?.cells;
  if (!header || header.length !== columns.length || columns.some((value, index) => normalize(header[index]) !== normalize(value))) {
    throw new Error(`Use the template columns: ${columns.join(", ")}.`);
  }
  return rows.slice(1);
}

function certificateRows(results: SheetRow[], summary: SheetRow[]) {
  const groups: BatchRow[] = [];
  const summaries = new Map<string, SheetRow[]>();
  for (const row of dataRows(summary, summaryColumns)) {
    const key = row.cells[1]?.toUpperCase() ?? "";
    const matches = summaries.get(key) ?? [];
    matches.push(row);
    summaries.set(key, matches);
  }

  let current: (BatchRow & { subjects: { name: string; grade: string }[] }) | undefined;
  for (const { line, cells } of dataRows(results, resultsColumns)) {
    const [, reference = "", name = "", qualification = "", subject = "", grade = "", date = ""] = cells;
    if (reference || name || qualification || date || !current) {
      current = { line, reference: reference.toUpperCase(), name, qualification, date: dateText(date), subjects: [], workbook: true };
      groups.push(current);
    }
    current.subjects.push({ name: subject, grade });
    if (cells.length > resultsColumns.length) current.problem = `Unexpected columns on Results row ${line}.`;
  }

  for (const row of groups) {
    const summaryRow = summaries.get(row.reference ?? "")?.shift();
    const [, , name, qualification, count, overallResult, date = ""] = summaryRow?.cells ?? [];
    if (!summaryRow) {
      row.problem ??= "Missing matching row in Certificate Summary.";
    } else if (summaryRow.cells.length > summaryColumns.length || row.name !== name || row.qualification !== qualification ||
      row.date !== dateText(date) || Number(count) !== (row.subjects as unknown[]).length || !overallResult) {
      row.problem ??= `Certificate Summary row ${summaryRow.line} must match the student, certificate name, award date and subject count, and include an overall result.`;
    }
    row.overallResult = overallResult;
  }
  for (const rows of summaries.values()) {
    for (const { line, cells } of rows) {
      groups.push({ line, sheet: "Certificate Summary", reference: cells[1], name: cells[2] ?? "", problem: "Missing matching certificate in Results." });
    }
  }
  return groups;
}

export function readImportCsv(source: string, register: ImportRegister): BatchRow[] {
  const rows = parseCsv(source).map((cells, index) => ({ cells, line: index + 1 }));
  if (register !== "certificates") return catalogueRows(rows, register);

  const aliases: Record<string, string> = {
    learner_name: "name", programme_code: "programme", centre_id: "centre", date_issued: "date",
    maskedidentity: "maskedIdentity", overallresult: "overallResult",
  };
  const keys = rows[0]?.cells.map((label) => aliases[normalize(label)] ?? normalize(label));
  if (!keys || new Set(keys).size !== keys.length || !["name", "programme", "centre", "date"].every((key) => keys.includes(key))) {
    throw new Error("Use the Excel template or a certificate CSV with name, programme, centre and date columns.");
  }
  const headings = ["reference", "name", "programme", "centre", "date", "registrar", "grades", "maskedIdentity", "overallResult"];
  return rows.slice(1).map(({ cells, line }) => {
    const fields = Object.fromEntries(headings.map((key) => [key, cells[keys.indexOf(key)] ?? ""]));
    return { ...fields, line, name: fields.name, invalidColumns: cells.length !== keys.length, grades: fields.grades ? fields.grades.split("|").map((grade) => grade.trim()) : [] };
  });
}

function catalogueRows(rows: SheetRow[], register: Exclude<ImportRegister, "certificates">): BatchRow[] {
  return dataRows(rows, register === "centres" ? centreColumns : memberColumns).map(({ line, cells }) => {
    const problem = cells.length > (register === "centres" ? centreColumns.length : memberColumns.length) ? "Unexpected columns." : undefined;
    if (register === "centres") {
      const [reference, name = "", city, state, country, code = "", registrar = "", contact, email, programmes = ""] = cells;
      return { line, reference: reference?.toUpperCase(), name, problem, location: [city, state, country].filter(Boolean).join(", "),
        country: code.toUpperCase(), registrar: registrar.toUpperCase(), contact, email, scope: programmes.split("|").map((value) => value.trim().toUpperCase()).filter(Boolean) };
    }
    const [reference, name = "", level, title, letters, email, admission = "", centre, programme, credential, date = "", expires = "", payment = ""] = cells;
    const routes: Record<string, string> = { "completed an aipq programme": "programme", "professional experience": "experience" };
    return { line, reference: reference?.toUpperCase(), name, problem, level, title, letters: letters?.toUpperCase(), email,
      admission: routes[normalize(admission)] ?? normalize(admission), centre: centre?.toUpperCase(), programme: programme?.toUpperCase(),
      credential: credential?.toUpperCase(), date: dateText(date), expires: dateText(expires), payment: normalize(payment) };
  });
}

export async function readImportWorkbook(file: File, register: ImportRegister) {
  const { Workbook } = await import("exceljs");
  const workbook = new Workbook();
  try {
    await workbook.xlsx.load(await file.arrayBuffer());
  } catch {
    throw new Error("Choose a readable .xlsx workbook.");
  }

  function readSheet(name: string) {
    const sheet = workbook.getWorksheet(name);
    if (!sheet) throw new Error(`The workbook is missing the ${name} sheet.`);
    const rows: SheetRow[] = [];
    sheet.eachRow((row, line) => {
      const cells: string[] = [];
      row.eachCell((cell, column) => {
        if (cell.isMerged && cell.master.address !== cell.address) return;
        const value = cell.result ?? cell.value;
        cells[column - 1] = value instanceof Date ? value.toISOString().slice(0, 10) : cell.text.trim();
      });
      if (cells.some(Boolean)) rows.push({ line, cells: Array.from(cells, (value) => value ?? "") });
    });
    if (rows[0]?.line !== 1) throw new Error(`Put the ${name} headers in row 1.`);
    return rows;
  }

  const rows = readSheet(importRegisters[register].sheet);
  return register === "certificates" ? certificateRows(rows, readSheet("Certificate Summary")) : catalogueRows(rows, register);
}

export async function importTemplate(register: ImportRegister) {
  const { Workbook } = await import("exceljs");
  const workbook = new Workbook();

  function sheet(name: string, columns: string[], rows: (string | number)[][]) {
    const worksheet = workbook.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }] });
    worksheet.addRows([columns, ...rows]);
    worksheet.columns.forEach((column, index) => {
      column.width = Math.min(48, Math.max(9, columns[index].length + 4, ...rows.map((row) => String(row[index] ?? "").length + 2)));
    });
    worksheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
    worksheet.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF10213A" } };
    return worksheet;
  }

  if (register === "certificates") {
    const example = ["AIPQ/DEMO/2026/01", "Jamie Example", "Demo Certificate"];
    const date = "18th October 2026";
    const results = sheet("Results", resultsColumns, [
      [1, ...example, "Introduction to Practice", "Pass", date],
      [2, "", "", "", "Applied Practice", "Pass", ""],
    ]);
    for (const column of ["B", "C", "D", "G"]) results.mergeCells(`${column}2:${column}3`);
    sheet("Certificate Summary", summaryColumns, [[1, ...example, 2, "Pass", date]]);
  } else if (register === "centres") {
    sheet("Learning Centres", centreColumns, [
      ["", "Example Learning Centre", "Boston", "MA", "United States", "US", "", "Jamie Example", "centre@example.org", ""],
    ]);
  } else {
    sheet("Memberships", memberColumns, [
      ["", "Jamie Example", "Associate Member", "", "", "member@example.org", "experience", "", "", "", "2026-10-18", "2027-10-18", "paid"],
    ]);
  }
  const buffer = await workbook.xlsx.writeBuffer();
  return new Blob([new Uint8Array(buffer)], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}
