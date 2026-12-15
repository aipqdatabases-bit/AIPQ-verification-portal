import { createHash } from "node:crypto";
import { appendAudit, dateField, field, InputError, reply, requireInput, transaction } from "./admin-data.mjs";
import { registerPool } from "./register.mjs";
import { findProgramme } from "./programmes.mjs";
import { certificateFormat } from "./identifiers.mjs";

const codePattern = /^[A-Z0-9]+$/;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const isoDatePattern = /^\d{4}-\d{2}-\d{2}$/;
const recordQueries = {
  certificates: `SELECT reference_number AS reference, learner_name AS name, qualification_code AS programme,
    centre_id AS centre, delivery_centre AS "centreName", issue_date::text AS date, status,
    learner_reference AS "learnerReference", learner_registrar_id AS registrar,
    date_of_birth::text AS "dateOfBirth", passport_number AS passport,
    masked_identity_document_number AS "maskedIdentity", overall_result AS "overallResult", transcript_grade_scale AS "gradeScale",
    xmin::text AS version, (SELECT COALESCE(jsonb_agg(jsonb_build_object('code', subject_code, 'name', subject_name,
      'grade', grade, 'credits', credits, 'allowedGrades', allowed_grades) ORDER BY display_order), '[]')
      FROM aipq.transcript_subjects WHERE certificate_reference = reference_number) AS subjects
    FROM aipq.certificates WHERE NOT is_demo AND deleted_at IS NULL AND reference_number = $1`,
  centres: `SELECT approval_id AS reference, name, location, approval_country_code AS country,
    registrar_code AS registrar, contact_name AS contact, contact_email AS email,
    approved_since AS date, approval_valid_through AS "validThrough", delivery_scope AS scope, status,
    xmin::text AS version FROM aipq.learning_centres WHERE NOT is_demo AND deleted_at IS NULL AND approval_id = $1`,
  memberships: `SELECT membership_number AS reference, name, contact_email AS email, membership_level AS level,
    title, designatory_letters AS letters, admission, programme_code AS programme, centre_id AS centre,
    (SELECT name FROM aipq.programmes WHERE code = programme_code) AS "programmeName",
    (SELECT name FROM aipq.learning_centres WHERE approval_id = centre_id) AS "centreName",
    credential_reference AS credential, member_since AS date, expires_on::text AS expires, payment_status AS payment,
    status, xmin::text AS version FROM aipq.memberships WHERE NOT is_demo AND deleted_at IS NULL AND membership_number = $1`,
};

const recordTargets = {
  certificates: ["certificates", "reference_number"],
  programmes: ["programmes", "code"],
  centres: ["learning_centres", "approval_id"],
  memberships: ["memberships", "membership_number"],
};

async function record(db, register, reference, { allowImported = false } = {}) {
  const result = register === "programmes" ? await findProgramme(db, reference, { allowImported })
    : (await db.query(recordQueries[register], [reference])).rows[0];
  requireInput(result, "No live record matches that reference.", 404);
  return result;
}

async function options(db) {
  const [programmes, centres, levels] = await Promise.all([
    db.query("SELECT code AS reference, name, level, subjects, grades, grade_scales AS \"gradeScales\" FROM aipq.programmes WHERE deleted_at IS NULL ORDER BY name, code"),
    db.query(`SELECT approval_id AS reference, name, status, delivery_scope AS scope, registrar_code AS registrar
      FROM aipq.learning_centres WHERE NOT is_demo AND deleted_at IS NULL ORDER BY name, approval_id`),
    db.query(`SELECT name, designation FROM aipq.membership_levels
      UNION ALL SELECT DISTINCT membership_level, NULL FROM aipq.memberships m WHERE NOT is_demo AND deleted_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM aipq.membership_levels WHERE name = m.membership_level) ORDER BY name`),
  ]);
  return { programmes: programmes.rows, centres: centres.rows, levels: levels.rows };
}

export async function readEditor(url) {
  const register = url.searchParams.get("register");
  requireInput(Object.hasOwn(recordTargets, register), "Choose a register.");
  const reference = field(url.searchParams.get("reference"), "reference", { optional: true, max: 120 });
  const db = registerPool();
  const [values, current] = await Promise.all([options(db), reference ? record(db, register, reference, { allowImported: true }) : null]);
  return reply(200, { ...values, record: current });
}

// All allocation and administrative register edits share the workbook import lock.
// Compare numeric suffixes so padded and unpadded existing identifiers both reserve their number.
const sequenceSources = {
  certificate: recordTargets.certificates,
  learner: ["certificates", "learner_reference"],
  centre: recordTargets.centres,
  member: recordTargets.memberships,
};

async function allocate(db, kind, prefix, width = 1) {
  const [table, column] = sequenceSources[kind];
  const { rows: [{ next }] } = await db.query(`
    SELECT (COALESCE(max(substring(${column} FROM length($1) + 1)::numeric), 0) + 1)::text AS next
    FROM aipq.${table} WHERE starts_with(${column}, $1)
      AND substring(${column} FROM length($1) + 1) ~ '^[0-9]+$'
  `, [prefix]);
  const formatted = next.padStart(width, "0");
  requireInput(kind !== "centre" || formatted.length === 5, "No centre identifiers remain for this country.", 409);
  return formatted;
}

async function programme(db, body, current) {
  const code = current?.reference ?? field(body.code, "program code", { pattern: codePattern, max: 32 });
  const name = field(body.name, "program name");
  const level = field(body.level, "qualification level", { max: 120 });
  requireInput(Array.isArray(body.subjects) && body.subjects.length > 0 && body.subjects.length <= 100, "Enter 1 to 100 subjects.");
  const scales = body.gradeScales ?? [];
  requireInput(Array.isArray(scales) && scales.length <= 40, "Enter up to 40 grade scales.");
  function validateGrades(values) {
    requireInput(Array.isArray(values) && values.length > 0 && values.length <= 40, "Enter 1 to 40 allowed grades per scale.");
    const grades = values.map((grade) => field(grade, "grade", { max: 40, pattern: /^[^|,]+$/ }));
    requireInput(new Set(grades).size === grades.length, "Grades must be unique within each scale.");
    return grades;
  }
  const gradeScales = scales.map((scale) => ({
    name: field(scale?.name, "scale name", { max: 60 }), grades: validateGrades(scale?.grades),
  }));
  requireInput(new Set(gradeScales.map(({ name }) => name.toLowerCase())).size === scales.length, "Scale names must be unique.");
  const grades = scales.length ? [...new Set(gradeScales.flatMap((scale) => scale.grades))] : validateGrades(body.grades);
  const subjects = body.subjects.map((subject, index) => {
    const code = field(subject?.code ?? (current ? undefined : `SUB${index + 1}`), "subject code", { pattern: /^[A-Z0-9-]+$/, max: 32 });
    const name = field(subject?.name, "subject name");
    const credits = subject?.credits ?? null;
    requireInput(credits === null || (Number.isInteger(credits) && credits >= 0 && credits <= 10000), "Enter whole-number credits or leave them blank.");
    if (!scales.length) {
      const defaultGrade = field(subject.defaultGrade, "default grade", { optional: true, max: 40 });
      requireInput(!defaultGrade || grades.includes(defaultGrade), "Choose a default grade from the program grade scale.");
      return { code, name, credits, defaultGrade: defaultGrade || undefined };
    }
    const scale = subject.scale;
    requireInput(Number.isInteger(scale) && gradeScales[scale], "Choose a grade scale for every subject.");
    return { code, name, credits, scale };
  });
  requireInput(new Set(subjects.map((subject) => subject.code)).size === subjects.length, "Subject codes must be unique.");
  const values = [code, name, level, JSON.stringify(subjects), grades, JSON.stringify(gradeScales)];
  const result = current && !current.version.startsWith("imported:")
    ? await db.query(`UPDATE aipq.programmes SET name = $2, level = $3, subjects = $4, grades = $5, grade_scales = $6, updated_at = now()
        WHERE code = $1`, values)
    : await db.query(`INSERT INTO aipq.programmes (code, name, level, subjects, grades, grade_scales) VALUES ($1, $2, $3, $4, $5, $6)
        ON CONFLICT (code) DO NOTHING`, values);
  requireInput(result.rowCount, "That program code already exists.", 409);
  return code;
}

async function approvedCentre(db, reference, selected) {
  const centre = await record(db, "centres", field(reference, "centre reference", { max: 120 }));
  requireInput(centre.status === "approved", "Choose an approved centre.");
  requireInput(centre.scope.includes(selected.reference) || centre.scope.includes(selected.name),
    "The centre must be approved to deliver this program.");
  return centre;
}

function retainedDate(value, label, previous) {
  return (value == null || value === "" || value === previous) && previous != null ? previous : dateField(value, label);
}

async function saveCentre(db, body, current) {
  const name = field(body.name, "centre name");
  const location = field(body.location, "location");
  const registrar = field(body.registrar, "registrar code", { optional: true, max: 32, pattern: codePattern });
  const contact = field(body.contact, "contact name", { optional: true });
  const email = field(body.email, "contact email", { optional: true, max: 254, pattern: emailPattern });
  const date = !current && body.date == null ? new Date().toISOString().slice(0, 10)
    : retainedDate(body.date, "approval start date", current?.date);
  const validThrough = body.validThrough == null || body.validThrough === "" ? current?.validThrough ?? ""
    : retainedDate(body.validThrough, "approval end date", current?.validThrough);
  if (isoDatePattern.test(date) && isoDatePattern.test(validThrough)) {
    requireInput(validThrough >= date, "Approval must end on or after its start date.");
  }
  requireInput(Array.isArray(body.scope) && body.scope.length <= 200, "Choose the approved programs.");
  const scope = [...new Set(body.scope.map((value) => field(value, "approved program")))];
  const newCodes = scope.filter((value) => !current?.scope.includes(value));
  const { rowCount } = await db.query("SELECT 1 FROM aipq.programmes WHERE code = ANY($1::text[]) AND deleted_at IS NULL", [newCodes]);
  requireInput(rowCount === newCodes.length, "Choose known programs for the centre.");
  const values = [name, location, registrar || null, contact || null, email || null, date, validThrough, scope];
  if (current) {
    await db.query(`UPDATE aipq.learning_centres SET name=$1, location=$2, registrar_code=$3, contact_name=$4,
      contact_email=$5, approved_since=$6, approval_valid_through=$7, delivery_scope=$8 WHERE approval_id=$9`, [...values, current.reference]);
    return current.reference;
  }
  const country = field(body.country, "two-letter country code", { pattern: /^[A-Z]{2}$/ });
  const prefix = `AIPQ/CTR/${country}/`;
  const reference = field(body.reference, "centre ID", { optional: true, pattern: /^AIPQ\/CTR\/[A-Z]{2}\/(?!00000)\d{5}$/ });
  requireInput(!reference || reference.startsWith(prefix), "The centre ID must match the country code.");
  const sequence = reference ? reference.slice(prefix.length) : await allocate(db, "centre", prefix, 5);
  const { rows: [created] } = await db.query(`INSERT INTO aipq.learning_centres
    (name, location, registrar_code, contact_name, contact_email, approved_since, approval_valid_through, delivery_scope,
      approval_country_code, approval_sequence, status)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'approved') ON CONFLICT (approval_id) DO NOTHING
    RETURNING approval_id AS reference`, [...values, country, sequence]);
  requireInput(created, "That centre ID already exists.", 409);
  return created.reference;
}

async function membership(db, body, current) {
  const name = field(body.name, "member name");
  const email = field(body.email, "member email", { optional: true, max: 254, pattern: emailPattern });
  const level = field(body.level, "membership level");
  const { rows: [tier] } = await db.query("SELECT designation FROM aipq.membership_levels WHERE name = $1", [level]);
  requireInput(tier || level === current?.level, "Choose a configured membership level.");
  const title = field(body.title, "membership title", { optional: true });
  const letters = current && body.letters === current.letters ? current.letters
    : field(body.letters, "designatory letters", { optional: true, max: 32, pattern: /^[FA][A-Z0-9]+$/ });
  const date = retainedDate(body.date, "activation date", current?.date);
  const expires = current && !body.expires ? current.expires : dateField(body.expires, "expiry date");
  if (expires && isoDatePattern.test(date)) requireInput(expires >= date, "Expiry must fall on or after activation.");
  const payment = field(body.payment, "payment status", { optional: current?.payment === null, pattern: /^(paid|due|overdue|waived)$/ }) || null;
  const admission = field(body.admission, "admission route", { optional: current?.admission === null, pattern: /^(programme|experience)$/ }) || null;
  let programmeCode = null, centreId = null, credential = null;
  if (admission === "programme") {
    programmeCode = field(body.programme, "program code", { max: 32 });
    centreId = field(body.centre, "centre reference", { max: 120 });
    const retained = programmeCode === current?.programme && centreId === current.centre;
    if (!retained) await approvedCentre(db, centreId, await record(db, "programmes", programmeCode));
    credential = field(body.credential, "credential reference", { optional: true, max: 120 }) || null;
    if (credential && !(retained && credential === current.credential)) {
      const certificate = await record(db, "certificates", credential);
      requireInput(certificate.programme === programmeCode && (!certificate.centre || certificate.centre === centreId),
        "The credential must match the selected program and centre.");
    }
  }
  const values = [name, email || null, level, title, letters, date, expires, payment, admission, programmeCode, centreId, credential];
  if (current) {
    await db.query(`UPDATE aipq.memberships SET name=$1, contact_email=$2, membership_level=$3, title=$4,
      designatory_letters=$5, member_since=$6, expires_on=$7, payment_status=$8, admission=$9, programme_code=$10,
      centre_id=$11, credential_reference=$12 WHERE membership_number=$13`, [...values, current.reference]);
    return current.reference;
  }
  const reference = field(body.reference, "membership number", { optional: true, max: 120 });
  const parts = /^AIPQ\/([FA][A-Z0-9]+)\/(\d{4})\/(\d+)$/.exec(reference);
  requireInput(!reference || parts, "Use AIPQ/DESIGNATION/YEAR/SEQUENCE with a designation beginning in F or A.");
  const designation = parts?.[1] ?? (letters || tier.designation);
  const year = parts?.[2] ?? date.slice(0, 4);
  const prefix = `AIPQ/${designation}/${year}/`;
  const sequence = parts?.[3] ?? await allocate(db, "member", prefix, 2);
  if (parts) {
    const { rowCount } = await db.query(`SELECT 1 FROM aipq.memberships WHERE starts_with(membership_number, $1)
      AND ltrim(substring(membership_number FROM length($1) + 1), '0') = ltrim($2, '0') LIMIT 1`, [prefix, sequence]);
    requireInput(!rowCount, "That membership number already exists.", 409);
  }
  const { rows: [created] } = await db.query(`INSERT INTO aipq.memberships
    (name, contact_email, membership_level, title, designatory_letters, member_since, expires_on, payment_status, admission,
      programme_code, centre_id, credential_reference, designation_id, membership_year, membership_sequence, status)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,'active') ON CONFLICT (membership_number) DO NOTHING
    RETURNING membership_number AS reference`,
  [...values, designation, year, sequence]);
  requireInput(created, "That membership number already exists.", 409);
  return created.reference;
}

function totalCredits(subjects) {
  return subjects.some(({ credits }) => credits != null)
    ? subjects.reduce((sum, subject) => sum + (subject.credits ?? 0), 0) : null;
}

function gradesFor(subjects, allowed, values, { optional = false, scales = [] } = {}) {
  requireInput(Array.isArray(values) && values.length === subjects.length, "Enter one grade for each transcript subject.");
  return subjects.map((subject, index) => {
    const grade = field(values[index], "subject grade", { max: 40, optional });
    const allowedGrades = subject.allowedGrades ?? scales[subject.scale]?.grades ?? allowed;
    requireInput(!grade || allowedGrades.includes(grade) || grade === subject.grade, `Invalid grade for ${subject.name}.`);
    return { ...subject, grade, allowedGrades };
  });
}

function learnerFields(body, current) {
  const date = dateField(body.date, "issue date");
  const birthDate = body.dateOfBirth === undefined ? current?.dateOfBirth : body.dateOfBirth;
  const dateOfBirth = birthDate == null || birthDate === "" ? null : dateField(birthDate, "date of birth");
  requireInput(!dateOfBirth || dateOfBirth <= date, "Date of birth must be on or before the issue date.");
  const passport = field(body.passport === undefined ? current?.passport : body.passport, "passport number", {
    optional: true, max: 64, pattern: /^[A-Za-z0-9]+(?:[ -][A-Za-z0-9]+)*$/,
  });
  const passportCharacters = passport.replace(/[ -]/g, "");
  const savedMask = body.passport !== undefined && current?.passport ? null : current?.maskedIdentity;
  const maskedIdentity = passport
    ? `••••${passportCharacters.length > 4 ? passportCharacters.slice(-4) : ""}`
    : field(body.maskedIdentity === undefined ? savedMask : body.maskedIdentity, "masked document number", { optional: true, max: 64 });
  const visible = maskedIdentity.replace(/[^A-Za-z0-9]/g, "");
  requireInput(!maskedIdentity || maskedIdentity === current?.maskedIdentity || (/^[A-Za-z0-9 .•*‑-]*[•*]{2,}[A-Za-z0-9 .•*‑-]*$/.test(maskedIdentity)
    && visible.length <= 6), "Enter a masked document number with no more than six visible letters or digits.");
  return {
    name: field(body.name, "learner name"),
    date, dateOfBirth, passport,
    maskedIdentity,
    overallResult: field(body.overallResult, "overall result", { optional: true, max: 100 }),
  };
}

async function prepareIssue(db, body, { imported = false } = {}) {
  const learner = learnerFields(body);
  const programme = await record(db, "programmes", field(body.programme, "program code", { max: 32 }));
  requireInput(programme.level && programme.subjects.length && programme.grades.length, "Configure the program subjects and grading scale first.");
  const centre = await approvedCentre(db, body.centre, programme);
  const registrar = field(body.registrar, "registrar code", { optional: true, max: 32, pattern: codePattern }) || "AIPQUSA";
  if (registrar !== "AIPQUSA") {
    const { rowCount } = await db.query("SELECT 1 FROM aipq.learning_centres WHERE NOT is_demo AND deleted_at IS NULL AND registrar_code = $1", [registrar]);
    requireInput(rowCount, "Choose a known registrar.");
  }
  const values = imported && !body.grades?.length ? programme.subjects.map(() => "") : body.grades;
  return { ...learner, programme, centre, registrar, subjects: gradesFor(programme.subjects, programme.grades, values, { optional: imported, scales: programme.gradeScales }) };
}

async function issue(db, input, issueKey = null) {
  const { programme, centre, registrar, subjects, date } = input;
  const year = date.slice(0, 4);
  const sequence = await allocate(db, "certificate", `AIPQ/${programme.reference}/${year}/`, 4);
  const learnerSequence = await allocate(db, "learner", `AIPQ/${registrar}/${programme.reference}/${year}/`, 4);
  const { rows: [{ reference }] } = await db.query(`INSERT INTO aipq.certificates
    (reference_program_id, reference_year, reference_sequence, learner_registrar_id, learner_program_id, learner_year,
      learner_sequence, qualification_code, qualification_name, qualification_level, issue_date, learner_name,
      masked_identity_document_number, overall_result, total_credits, centre_id, delivery_centre, issue_key, transcript_grade_scale,
      date_of_birth, passport_number, status)
    VALUES ($1,$2,$3,$4,$1,$2,$5,$1,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,'valid')
    RETURNING reference_number AS reference`, [programme.reference, year, sequence, registrar, learnerSequence, programme.name,
    programme.level, date, input.name, input.maskedIdentity || null, input.overallResult || null,
    totalCredits(subjects), centre.reference, centre.name, issueKey, programme.grades,
    input.dateOfBirth, input.passport || null]);
  await insertTranscript(db, reference, subjects);
  return reference;
}

async function insertTranscript(db, reference, subjects) {
  await db.query(`INSERT INTO aipq.transcript_subjects (certificate_reference, display_order, subject_code, subject_name, grade, credits, allowed_grades)
    SELECT $1, position, subject->>'code', subject->>'name', subject->>'grade', (subject->>'credits')::int,
      CASE WHEN jsonb_typeof(subject->'allowedGrades') = 'array' THEN ARRAY(SELECT jsonb_array_elements_text(subject->'allowedGrades')) END
    FROM jsonb_array_elements($2::jsonb) WITH ORDINALITY AS rows(subject, position)`, [reference, JSON.stringify(subjects)]);
}

async function editCertificate(db, body, current) {
  const learner = learnerFields(body, current);
  requireInput(learner.date.slice(0, 4) === current.date.slice(0, 4), "The issue year is part of the certificate reference.");
  const programmeCode = body.programme === undefined ? current.programme : field(body.programme, "program code", { max: 32 });
  if (programmeCode !== current.programme) {
    const programme = await record(db, "programmes", programmeCode);
    requireInput(programme.level && programme.subjects.length && programme.grades.length, "Configure the program subjects and grading scale first.");
    const centre = await approvedCentre(db, body.centre, programme);
    const subjects = gradesFor(programme.subjects, programme.grades, body.grades, { scales: programme.gradeScales });
    const { rowCount } = await db.query(`SELECT 1 FROM aipq.memberships WHERE credential_reference = $1 AND deleted_at IS NULL
      AND (programme_code IS DISTINCT FROM $2 OR centre_id IS DISTINCT FROM $3) LIMIT 1`, [current.reference, programmeCode, centre.reference]);
    requireInput(!rowCount, "A membership uses this certificate as its credential. Update that membership before changing the program.", 409);
    await db.query(`UPDATE aipq.certificates SET learner_name=$1, issue_date=$2, masked_identity_document_number=$3,
      overall_result=$4, centre_id=$5, delivery_centre=$6, date_of_birth=$7, passport_number=$8,
      qualification_code=$9, qualification_name=$10, qualification_level=$11, total_credits=$12, transcript_grade_scale=$13
      WHERE reference_number=$14`, [learner.name, learner.date, learner.maskedIdentity || null, learner.overallResult || null,
      centre.reference, centre.name, learner.dateOfBirth, learner.passport || null, programmeCode, programme.name, programme.level,
      totalCredits(subjects), programme.grades, current.reference]);
    await db.query("DELETE FROM aipq.transcript_subjects WHERE certificate_reference = $1", [current.reference]);
    await insertTranscript(db, current.reference, subjects);
    return current.reference;
  }
  let centre = { reference: current.centre, name: current.centreName };
  if (body.centre && body.centre !== current.centre) {
    centre = await approvedCentre(db, body.centre, await record(db, "programmes", current.programme));
  }
  const { rows: [catalogue] } = await db.query("SELECT grades FROM aipq.programmes WHERE code=$1", [current.programme]);
  const subjects = gradesFor(current.subjects, current.gradeScale ?? catalogue?.grades ?? [], body.grades, { optional: true });
  await db.query(`UPDATE aipq.certificates SET learner_name=$1, issue_date=$2, masked_identity_document_number=$3,
    overall_result=$4, centre_id=$5, delivery_centre=$6, date_of_birth=$7, passport_number=$8 WHERE reference_number=$9`,
  [learner.name, learner.date, learner.maskedIdentity || null, learner.overallResult || null, centre.reference, centre.name,
    learner.dateOfBirth, learner.passport || null, current.reference]);
  await db.query(`UPDATE aipq.transcript_subjects SET grade = grades.grade
    FROM unnest($2::text[]) WITH ORDINALITY AS grades(grade, position)
    WHERE certificate_reference = $1 AND display_order = grades.position`, [current.reference, subjects.map(({ grade }) => grade)]);
  return current.reference;
}

async function changeStatus(db, register, current, body, actor) {
  requireInput(body.confirmed === true, "Confirm the status change.");
  const reason = field(body.reason, "reason", { max: 500 });
  const status = body.status;
  requireInput(status !== current.status, "Choose a new status.");
  let replacement = null;
  if (register === "certificates") {
    requireInput(["valid", "revoked", "superseded"].includes(status), "Choose a certificate status.");
    if (status === "superseded") {
      replacement = field(body.replacement, "replacement reference", { max: 120 });
      const other = await record(db, register, replacement);
      requireInput(replacement !== current.reference && other.status === "valid", "Choose a different, valid replacement certificate.");
    }
    const today = new Date().toISOString().slice(0, 10);
    await db.query(`UPDATE aipq.certificates SET status=$2, replacement_reference=$3,
      supersede_reason=CASE WHEN $2='superseded' THEN $4 END, revocation_reason=CASE WHEN $2='revoked' THEN $4 END,
      revocation_date=CASE WHEN $2='revoked' THEN $5::date END WHERE reference_number=$1`,
    [current.reference, status, replacement, reason, today]);
  } else if (register === "centres") {
    requireInput(["approved", "suspended"].includes(status), "Choose a centre status.");
    await db.query("UPDATE aipq.learning_centres SET status=$2, suspension_note=CASE WHEN $2='suspended' THEN $3 END WHERE approval_id=$1",
      [current.reference, status, reason]);
  } else {
    requireInput(register === "memberships" && ["active", "inactive"].includes(status), "Choose a membership status.");
    await db.query("UPDATE aipq.memberships SET status=$2, inactive_note=CASE WHEN $2='inactive' THEN $3 END WHERE membership_number=$1",
      [current.reference, status, reason]);
  }
  await appendAudit(db, actor, register, "Status changed", current.reference, { from: current.status, to: status, reason, replacement });
}

const save = { centres: saveCentre, programmes: programme, memberships: membership };

async function deleteRecord(db, register, current, actor) {
  const [table, identifier] = recordTargets[register];
  if (register === "programmes" && current.version.startsWith("imported:")) {
    await db.query("INSERT INTO aipq.programmes (code, name, level, deleted_at) VALUES ($1, $2, $3, now())",
      [current.reference, current.name, current.level]);
  } else {
    await db.query(`UPDATE aipq.${table} SET deleted_at = now() WHERE ${identifier} = $1`, [current.reference]);
  }
  await appendAudit(db, actor, register, "Record deleted", current.reference);
  return reply(200, { reference: current.reference });
}

export async function writeRegister(body, actor) {
  const register = body.register;
  requireInput(Object.hasOwn(recordTargets, register), "Choose a register.");
  const deleting = body.action === "delete";
  if (deleting) requireInput(typeof body.confirmation === "string" && body.confirmation.trim() === "confirm", "Type confirm to delete this record.");
  return transaction(async (db) => {
    if (register === "memberships" && (body.action === "level" || body.action === "level-edit")) {
      const name = field(body.name, "level name");
      const designation = field(body.designation, "designation", { pattern: /^[FA][A-Z0-9]+$/, max: 32 });
      if (body.action === "level-edit") {
        const previous = field(body.originalLevel, "existing membership level");
        if (name !== previous) {
          const { rowCount } = await db.query("SELECT 1 FROM aipq.membership_levels WHERE name = $1", [name]);
          requireInput(!rowCount, "That membership level already exists.", 409);
        }
        const result = await db.query("UPDATE aipq.membership_levels SET name=$2, designation=$3 WHERE name=$1",
          [previous, name, designation]);
        requireInput(result.rowCount, "No configured membership level matches that name.", 404);
        if (name !== previous) await db.query("UPDATE aipq.memberships SET membership_level=$2 WHERE NOT is_demo AND deleted_at IS NULL AND membership_level=$1",
          [previous, name]);
        await appendAudit(db, actor, register, "Level edited", name, { previous, designation });
        return reply(200, { name, designation });
      }
      const result = await db.query("INSERT INTO aipq.membership_levels VALUES ($1,$2) ON CONFLICT DO NOTHING", [name, designation]);
      requireInput(result.rowCount, "That membership level already exists.", 409);
      await appendAudit(db, actor, register, "Level added", name, { designation });
      return reply(201, { name, designation });
    }
    const editing = deleting || body.action === "edit" || body.action === "status";
    requireInput(editing || body.action === "create", "Choose a valid register action.");
    const current = editing ? await record(db, register, field(body.reference, "reference", { max: 120 }), { allowImported: true }) : null;
    if (current) requireInput(current.version === body.version, "This record changed. Reload it before saving.", 409);
    if (deleting) return deleteRecord(db, register, current, actor);
    if (body.action === "status") {
      await changeStatus(db, register, current, body, actor);
      return reply(200, { reference: current.reference });
    }
    let reference;
    if (register === "certificates") {
      reference = current ? await editCertificate(db, body, current) : await issue(db, await prepareIssue(db, body));
    } else {
      reference = await save[register](db, body, current);
    }
    const detail = register === "certificates" && current && body.programme && body.programme !== current.programme
      ? { previousProgramme: current.programme, programme: body.programme } : undefined;
    await appendAudit(db, actor, register, current ? "Record edited" : "Record created", reference, detail);
    return reply(current ? 200 : 201, { reference });
  }, { serialize: true });
}

async function importWorkbookCertificate(db, row, reference) {
  const parts = certificateFormat.exec(reference);
  requireInput(parts && parts[1].length <= 32 && /[1-9]/.test(parts[3]), "Use AIPQ/PROGRAM/YEAR/SEQUENCE for the certificate number.");
  const [, code, year, sequence] = parts;
  const input = learnerFields(row);
  requireInput(input.date.slice(0, 4) === year, "The certificate number year must match the award date.");
  const qualification = field(row.qualification, "certificate name");
  requireInput(input.overallResult, "Enter an overall result.");
  requireInput(Array.isArray(row.subjects) && row.subjects.length > 0 && row.subjects.length <= 100, "Enter 1 to 100 subjects.");
  const subjects = row.subjects.map((subject) => ({
    name: field(subject?.name, "subject name"),
    grade: field(subject?.grade, "subject grade", { max: 40 }),
  }));
  requireInput(new Set(subjects.map(({ name }) => name.toLowerCase())).size === subjects.length, "Each subject may appear only once per certificate.");

  const programme = await findProgramme(db, code, { allowImported: false });
  const catalogue = new Map(programme?.subjects.map((subject) => [subject.name.trim().toLowerCase(), subject]));
  if (catalogue.size) {
    requireInput(subjects.length === catalogue.size && subjects.every(({ name }) => catalogue.has(name.toLowerCase())),
      "The transcript subjects must match the registered program.");
  }
  const transcript = subjects.map((subject) => {
    const configured = catalogue.get(subject.name.toLowerCase());
    const allowedGrades = programme?.gradeScales?.[configured?.scale]?.grades ?? programme?.grades;
    requireInput(!allowedGrades?.length || allowedGrades.includes(subject.grade), `Invalid grade for ${subject.name}.`);
    return { ...subject, allowedGrades: allowedGrades?.length ? allowedGrades : undefined, code: configured?.code ?? null, credits: configured?.credits ?? null };
  });
  await db.query(`INSERT INTO aipq.programmes (code, name) VALUES ($1,$2) ON CONFLICT (code) DO NOTHING`, [code, qualification]);
  await db.query(`INSERT INTO aipq.certificates (reference_program_id, reference_year, reference_sequence,
    qualification_code, qualification_name, qualification_level, issue_date, learner_name, overall_result,
    transcript_grade_scale, total_credits, status)
    VALUES ($1,$2,$3,$1,$4,$5,$6,$7,$8,$9,$10,'valid')`,
  [code, year, sequence, qualification, programme?.level ?? null, input.date, input.name, input.overallResult,
    programme?.grades.length ? programme.grades : null, totalCredits(transcript)]);
  await insertTranscript(db, reference, transcript);
  return reference;
}

async function findImportDuplicate(db, register, row, reference) {
  const [table, id] = recordTargets[register];
  if (reference) {
    const parts = /^(.*\/)(\d+)$/.exec(reference);
    const numericSuffix = parts && register !== "centres";
    const { rows: [existing] } = await db.query(numericSuffix
      ? `SELECT ${id} AS reference FROM aipq.${table} WHERE starts_with(upper(${id}), $1)
        AND substring(${id} FROM length($1) + 1) ~ '^[0-9]+$'
        AND ltrim(substring(${id} FROM length($1) + 1), '0') = ltrim($2, '0') LIMIT 1`
      : `SELECT ${id} AS reference FROM aipq.${table} WHERE upper(${id})=$1 LIMIT 1`,
    numericSuffix ? [parts[1].toUpperCase(), parts[2]] : [reference.toUpperCase()]);
    if (existing) return existing.reference;
  }
  const name = field(row.name, "name");
  if (register === "centres") {
    const location = field(row.location, "location");
    const { rows: [existing] } = await db.query(`SELECT approval_id AS reference FROM aipq.learning_centres
      WHERE NOT is_demo AND deleted_at IS NULL AND lower(trim(name))=lower($1) AND lower(trim(location))=lower($2) LIMIT 1`, [name, location]);
    return existing?.reference;
  }
  if (register === "memberships") {
    const email = field(row.email, "email", { optional: true, max: 254 });
    const level = field(row.level, "membership level");
    const date = dateField(row.date, "activation date");
    const { rows: [existing] } = await db.query(`SELECT membership_number AS reference FROM aipq.memberships
      WHERE NOT is_demo AND deleted_at IS NULL AND lower(trim(membership_level))=lower($1)
        AND ((lower(trim(name))=lower($2) AND member_since=$3)
          OR ($4<>'' AND lower(trim(contact_email))=lower($4))) LIMIT 1`, [level, name, date, email]);
    return existing?.reference;
  }
}

export async function importRegisterBatch(body, actor) {
  const register = body.register ?? "certificates";
  requireInput(["certificates", "centres", "memberships"].includes(register), "Choose an import register.");
  requireInput(Array.isArray(body.rows) && body.rows.length > 0 && body.rows.length <= 250, "Use a batch with 1 to 250 records.");
  requireInput(body.action === "preview" || body.action === "commit", "Validate or commit a batch.");
  const commit = body.action === "commit";
  requireInput(!commit || body.confirmed === true, "Confirm the import.");
  // Stage successful rows during preview so later rows see the same duplicates as a commit.
  return transaction(async (db) => {
    const results = [];
    const staged = new Map();
    for (const [index, row] of body.rows.entries()) {
      const result = { index, row: Number.isSafeInteger(row?.line) && row.line >= 2 ? row.line : index + 2 };
      function duplicateResult(reference, error) {
        const matchedIndex = commit ? undefined : staged.get(reference);
        return { ...result, status: "duplicate", reference, error,
          duplicateSource: matchedIndex === undefined ? "register" : "batch", matchedIndex };
      }
      await db.query("SAVEPOINT batch_record");
      try {
        requireInput(row && typeof row === "object" && !row.invalidColumns, "The row has a different number of columns from the header.");
        const reference = field(row.reference, "reference", { optional: true, max: 120 });
        const duplicate = await findImportDuplicate(db, register, row, reference);
        if (duplicate) {
          results.push(duplicateResult(duplicate));
        } else {
          requireInput(!row.problem, field(row.problem, "row error", { optional: true, max: 500 }));
          let created;
          if (register !== "certificates") {
            created = await save[register](db, { ...row, date: row.date || undefined });
          } else if (row.workbook === true) {
            created = await importWorkbookCertificate(db, row, reference);
          } else {
            requireInput(!reference, "Leave the reference blank to issue a new certificate from CSV.");
            const input = await prepareIssue(db, row, { imported: true });
            const fingerprint = createHash("sha256").update(JSON.stringify([input.name.toLowerCase(), input.date,
              input.programme.reference, input.centre.reference, input.registrar, input.subjects.map(({ grade }) => grade)])).digest("hex");
            const { rows: [existing] } = await db.query("SELECT reference_number AS reference FROM aipq.certificates WHERE issue_key=$1", [fingerprint]);
            if (existing) {
              results.push(duplicateResult(existing.reference));
            } else {
              created = await issue(db, input, fingerprint);
            }
          }
          if (created) {
            if (commit) await appendAudit(db, actor, register, "Record imported", created);
            staged.set(created, index);
            results.push({ ...result, reference: commit ? created : reference, status: commit ? "imported" : "ready" });
          }
        }
      } catch (error) {
        if (!(error instanceof InputError) && error.code !== "23505") throw error;
        await db.query("ROLLBACK TO SAVEPOINT batch_record");
        if (error.status === 409 || error.code === "23505") {
          results.push(duplicateResult(row.reference, error.message));
        } else {
          results.push({ ...result, status: "error", error: error.message });
        }
      }
      await db.query("RELEASE SAVEPOINT batch_record");
    }
    return reply(200, { results });
  }, { serialize: true, preview: !commit });
}
