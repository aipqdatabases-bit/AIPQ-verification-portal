import { isDeepStrictEqual } from "node:util";
import pg from "pg";
import readWorkbook from "read-excel-file/node";
import { certificateFormat } from "../identifiers.mjs";
import { appendAudit } from "../admin-data.mjs";
import "../env.mjs";

const summaryHeaders = ["#", "Certificate Number", "Student Name", "Certificate Name",
  "No. of Subjects", "Overall Result", "Date of Award"];
const resultsHeaders = ["#", "Certificate Number", "Student Name", "Certificate Name",
  "Subject", "Grade", "Date of Award"];
const months = ["January", "February", "March", "April", "May", "June", "July",
  "August", "September", "October", "November", "December"];

function requiredText(value, location) {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`${location} must contain text.`);
  }
  return value.trim();
}

function awardDate(value, location) {
  if (value instanceof Date && Number.isFinite(value.getTime())) return value.toISOString().slice(0, 10);

  const match = typeof value === "string" && value.trim().match(/^(\d{1,2})(?:st|nd|rd|th)? ([A-Za-z]+) (\d{4})$/);
  if (match) {
    const [, day, month, year] = match;
    const monthNumber = months.indexOf(month) + 1;
    const iso = `${year}-${String(monthNumber).padStart(2, "0")}-${day.padStart(2, "0")}`;
    const parsed = new Date(`${iso}T00:00:00Z`);
    if (Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === iso) return iso;
  }
  throw new Error(`${location} must contain a valid award date.`);
}

function sheetRows(workbook, name, headers) {
  const sheet = workbook.find(({ sheet }) => sheet === name);
  if (!sheet || !headers.every((header, index) => sheet.data[0]?.[index] === header)) {
    throw new Error(`Missing sheet or unexpected headers in ${name}.`);
  }
  return sheet.data.slice(1).entries();
}

async function readCertificates(file) {
  const workbook = await readWorkbook(file);
  const certificates = new Map();
  for (const [index, row] of sheetRows(workbook, "Certificate Summary", summaryHeaders)) {
    if (row.every((cell) => cell == null)) continue;
    const location = `Certificate Summary row ${index + 2}`;
    const [, number, name, qualification, count, result, date] = row;
    const reference = requiredText(number, `${location} certificate number`);
    const parts = reference.match(certificateFormat);
    const issued = awardDate(date, location);
    if (!parts || parts[2] !== issued.slice(0, 4) || certificates.has(reference)) {
      throw new Error(`${location} has an invalid or duplicate certificate number.`);
    }
    if (!Number.isInteger(count) || count < 1) {
      throw new Error(`${location} has an invalid subject count.`);
    }
    const [, program, year, sequence] = parts;
    certificates.set(reference, {
      reference, program, year, sequence, issued, count, subjects: [],
      name: requiredText(name, `${location} student name`),
      qualification: requiredText(qualification, `${location} certificate name`),
      result: requiredText(result, `${location} overall result`),
    });
  }
  if (!certificates.size) throw new Error("The workbook contains no certificates.");

  let certificate;
  for (const [index, row] of sheetRows(workbook, "Results", resultsHeaders)) {
    if (row.every((cell) => cell == null)) continue;
    const location = `Results row ${index + 2}`;
    const [, number, name, qualification, subject, grade, date] = row;
    if (number != null) {
      certificate = certificates.get(requiredText(number, `${location} certificate number`));
      if (!certificate || certificate.subjects.length ||
        certificate.name !== requiredText(name, `${location} student name`) ||
        certificate.qualification !== requiredText(qualification, `${location} certificate name`) ||
        certificate.issued !== awardDate(date, location)) {
        throw new Error(`${location} does not match a unique certificate in Certificate Summary.`);
      }
    } else if (!certificate || name != null || qualification != null || date != null) {
      throw new Error(`${location} has an invalid transcript continuation.`);
    }
    certificate.subjects.push({
      name: requiredText(subject, `${location} subject`),
      grade: requiredText(grade, `${location} grade`),
    });
  }

  for (const certificate of certificates.values()) {
    if (certificate.subjects.length !== certificate.count) {
      throw new Error(`${certificate.reference} has a subject count mismatch between sheets.`);
    }
  }
  return [...certificates.values()];
}

async function removeDemoRecords(client) {
  const subjects = await client.query(`DELETE FROM aipq.transcript_subjects AS subject
    USING aipq.certificates AS certificate
    WHERE subject.certificate_reference = certificate.reference_number AND certificate.is_demo`);
  const certificates = await client.query("DELETE FROM aipq.certificates WHERE is_demo");
  const centres = await client.query("DELETE FROM aipq.learning_centres WHERE is_demo");
  const members = await client.query("DELETE FROM aipq.memberships WHERE is_demo");
  return `Removed ${certificates.rowCount} demo certificates, ${subjects.rowCount} demo subject results, ${centres.rowCount} demo centres and ${members.rowCount} demo memberships.`;
}

async function importCertificates(certificates, replaceDemo) {
  if (!process.env.DATABASE_URL) throw new Error("Set DATABASE_URL before importing certificates.");

  const client = new pg.Client({ connectionString: process.env.DATABASE_URL,
    connectionTimeoutMillis: 5_000, statement_timeout: 30_000 });
  try {
    await client.connect();
    await client.query("BEGIN");
    await client.query("SET LOCAL lock_timeout = '10s'");
    await client.query("SELECT pg_advisory_xact_lock(854431, 1)");
    const removed = replaceDemo ? await removeDemoRecords(client) : undefined;
    let inserted = 0;
    for (const certificate of certificates) {
      const { reference, program, year, sequence, qualification, issued, name, result, subjects } = certificate;
      const { rows } = await client.query(`INSERT INTO aipq.certificates (
        reference_program_id, reference_year, reference_sequence, qualification_name,
        qualification_code, issue_date, learner_name, overall_result, status
      ) VALUES ($1, $2, $3, $4, $1, $5, $6, $7, 'valid')
      ON CONFLICT (reference_number) DO NOTHING RETURNING reference_number`,
      [program, year, sequence, qualification, issued, name, result]);

      if (rows.length) {
        inserted += 1;
        await client.query(`INSERT INTO aipq.programmes (code, name) VALUES ($1, $2) ON CONFLICT (code) DO NOTHING`,
          [program, qualification]);
        for (const [index, subject] of subjects.entries()) {
          await client.query(`INSERT INTO aipq.transcript_subjects (
            certificate_reference, display_order, subject_name, grade
          ) VALUES ($1, $2, $3, $4)`, [rows[0].reference_number, index + 1, subject.name, subject.grade]);
        }
      }

      const { rows: [stored] } = await client.query(`SELECT qualification_name AS qualification,
        qualification_code AS program, to_char(issue_date, 'YYYY-MM-DD') AS issued,
        learner_name AS name, overall_result AS result, is_demo AS "isDemo",
        (SELECT jsonb_agg(jsonb_build_object('name', subject_name, 'grade', grade) ORDER BY display_order)
          FROM aipq.transcript_subjects WHERE certificate_reference = $1) AS subjects
        FROM aipq.certificates WHERE reference_number = $1 FOR UPDATE`, [reference]);
      if (!isDeepStrictEqual(stored, { qualification, program, issued, name, result, isDemo: false, subjects })) {
        throw new Error(`Stored certificate ${reference} conflicts with the workbook. The import was rolled back.`);
      }
    }
    if (inserted || removed) {
      await appendAudit(client, "Workbook importer", "certificates", "Workbook imported", "Certificate register", {
        inserted, demoRemoved: Boolean(removed),
      });
    }
    await client.query("COMMIT");
    return { removed, inserted };
  } finally {
    await client.end();
  }
}

try {
  const [file, option, ...extra] = process.argv.slice(2);
  if (!file || file.startsWith("--") || extra.length || (option && !["--validate", "--replace-demo"].includes(option))) {
    throw new Error("Usage: npm run db:import:certificates -- <workbook.xlsx> [--validate | --replace-demo]");
  }
  const certificates = await readCertificates(file);
  const subjectCount = certificates.reduce((sum, certificate) => sum + certificate.subjects.length, 0);
  console.log(`Validated ${certificates.length} certificates and ${subjectCount} subject results.`);

  if (option !== "--validate") {
    const { removed, inserted } = await importCertificates(certificates, option === "--replace-demo");
    console.log(`Verified ${certificates.length} certificates and ${subjectCount} subject results in PostgreSQL (${inserted} new certificates).`);
    if (removed) console.log(removed);
  }
} catch (error) {
  // Database diagnostics can contain connection details or personal data.
  const code = typeof error.code === "string" && /^[A-Z0-9_]+$/.test(error.code) ? error.code : null;
  console.error(code ? `Certificate import failed (${code}).` : error.message);
  process.exitCode = 1;
}
