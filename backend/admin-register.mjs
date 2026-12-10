import { timingSafeEqual } from "node:crypto";
import { validSecret } from "./admin-accounts.mjs";
import { findRecord, registerPool } from "./register.mjs";
import { csvReply, reply } from "./admin-data.mjs";
import { findProgramme } from "./programmes.mjs";
import { hasPermission } from "./admin-permissions.mjs";

// All SQL identifiers below are fixed application constants. Search and record IDs are parameters.
const registers = new Map(Object.entries({
  certificates: {
    type: "cert", table: "certificates", reference: "reference_number", name: "learner_name",
    summary: "qualification_name", date: "issue_date", order: "issue_date DESC, reference_number",
    statuses: ["valid", "superseded", "revoked"],
  },
  centres: {
    type: "centre", table: "learning_centres", reference: "approval_id", name: "name",
    summary: "location", date: "approved_since", order: "lower(name), approval_id",
    statuses: ["approved", "suspended"],
  },
  memberships: {
    type: "member", table: "memberships", reference: "membership_number", name: "name",
    summary: "membership_level", date: "member_since", order: "lower(name), membership_number",
    statuses: ["active", "inactive"],
  },
}));

const catalogue = `SELECT p.code AS reference, p.name, p.level AS summary,
    (SELECT max(issue_date) FROM aipq.certificates WHERE qualification_code = p.code AND NOT is_demo AND deleted_at IS NULL) AS date
  FROM aipq.programmes p WHERE p.deleted_at IS NULL
  UNION ALL SELECT * FROM (
    SELECT DISTINCT ON (qualification_code) qualification_code, qualification_name, qualification_level, issue_date
    FROM aipq.certificates c WHERE NOT is_demo AND deleted_at IS NULL AND NOT EXISTS (SELECT 1 FROM aipq.programmes WHERE code = c.qualification_code)
    ORDER BY qualification_code, issue_date DESC, reference_number
  ) AS imported`;

export function authorizeAdmin(headers) {
  const expected = process.env.ADMIN_API_TOKEN;
  const provided = headers["x-aipq-admin-token"];
  return validSecret(expected) && validSecret(provided)
    && timingSafeEqual(Buffer.from(expected), Buffer.from(provided));
}

async function readOverview() {
  const pool = registerPool();
  const totals = await Promise.all([...registers].map(async ([key, { table }]) => {
    const { rows } = await pool.query(`SELECT status, count(*)::integer AS count
      FROM aipq.${table} WHERE NOT is_demo AND deleted_at IS NULL GROUP BY status`);
    return [key, Object.fromEntries(rows.map(({ status, count }) => [status, count]))];
  }));
  return Object.fromEntries(totals);
}

const certificateCsvColumns = ["reference", "name", "programme", "centre", "date", "registrar", "grades", "maskedIdentity", "overallResult", "status"];
const issuedThisWeek = "issue_date BETWEEN date_trunc('week', now() AT TIME ZONE 'UTC')::date AND (now() AT TIME ZONE 'UTC')::date";
const validThroughIso = `(CASE
    WHEN approval_valid_through ~ '^\\d{4}-\\d{2}-\\d{2}$' THEN approval_valid_through
    WHEN approval_valid_through ~* '^(January|February|March|April|May|June|July|August|September|October|November|December) [1-9][0-9]{3}$'
      THEN (to_date(approval_valid_through, 'FMMonth YYYY') + interval '1 month - 1 day')::date::text
  END)`;
const upcomingRenewals = `status = 'approved' AND ${validThroughIso} BETWEEN current_date::text AND (current_date + 90)::text`;
const overdueApprovals = `status = 'approved' AND ${validThroughIso} < current_date::text`;
const outstandingPayments = "payment_status IN ('due', 'overdue')";

async function readPage(key, q, status, page, limit, filters = {}, { exporting = false, workbook = false, includeLearnerDetails = false } = {}) {
  const register = registers.get(key);
  const source = register ? `aipq.${register.table}` : `(${catalogue}) AS catalogue`;
  const { reference, name, summary, date, order } = register ?? {
    reference: "reference", name: "name", summary: "summary", date: "date", order: "reference",
  };
  const statusColumn = register ? "status" : "NULL::text";
  const conditions = [register ? "NOT is_demo AND deleted_at IS NULL AND ($2 = '' OR status = $2)" : "$2 = ''"];
  const values = [q, status];
  const filterColumns = key === "certificates" ? {
    programme: "qualification_code", level: "qualification_level", centre: "COALESCE(centre_id, delivery_centre)",
    month: "to_char(issue_date, 'YYYY-MM')",
  } : key === "memberships" ? { level: "membership_level", admission: "admission", payment: "payment_status" } : {};
  for (const [filter, column] of Object.entries(filterColumns)) {
    if (!filters[filter]) continue;
    if (filter === "payment" && filters.payment === "outstanding") {
      conditions.push(outstandingPayments);
      continue;
    }
    values.push(filters[filter]);
    conditions.push(`${column} = $${values.length}`);
  }
  if (key === "certificates" && filters.period === "week") conditions.push(issuedThisWeek);
  if (key === "centres" && filters.renewals === "soon") conditions.push(upcomingRenewals);
  if (key === "centres" && filters.renewals === "overdue") conditions.push(overdueApprovals);
  const where = `${conditions.join(" AND ")} AND ($1 = '' OR strpos(lower(${reference}), lower($1)) > 0
    OR strpos(lower(${name}), lower($1)) > 0 OR strpos(lower(${summary}), lower($1)) > 0
    ${key === "certificates" ? "OR strpos(lower(learner_reference), lower($1)) > 0" : ""})`;
  const db = registerPool();
  if (workbook) {
    const { rows } = await db.query(`SELECT reference_number AS reference, learner_name AS name,
      qualification_name AS qualification, issue_date::text AS date, overall_result AS "overallResult",
      (SELECT COALESCE(jsonb_agg(jsonb_build_object('name', subject_name, 'grade', grade) ORDER BY display_order), '[]')
        FROM aipq.transcript_subjects WHERE certificate_reference = reference_number) AS subjects
      FROM ${source} WHERE ${where} ORDER BY ${order}`, values);
    return reply(200, { certificates: rows });
  }
  if (exporting) {
    const projections = {
      certificates: `reference_number, learner_name, qualification_code, COALESCE(centre_id, delivery_centre),
        issue_date::text, learner_registrar_id, (SELECT string_agg(grade, '|' ORDER BY display_order)
          FROM aipq.transcript_subjects WHERE certificate_reference = reference_number),
        masked_identity_document_number, overall_result, status`,
      centres: "approval_id, name, location, status, approved_since, approval_valid_through, array_to_string(delivery_scope, '|')",
      memberships: "membership_number, name, membership_level, title, designatory_letters, member_since, expires_on::text, status, admission, payment_status",
    };
    const columns = {
      certificates: certificateCsvColumns,
      centres: ["reference", "name", "location", "status", "approved_since", "valid_through", "programmes"],
      memberships: ["reference", "name", "level", "title", "letters", "activation", "expiry", "status", "admission", "payment"],
    };
    const { rows } = await db.query({ text: `SELECT ${projections[key]} FROM ${source} WHERE ${where} ORDER BY ${order}`, values, rowMode: "array" });
    return csvReply(key, columns[key], rows);
  }
  const certificateFields = key === "certificates" ? `, learner_reference AS "learnerReference",
    qualification_level AS "qualificationLevel", delivery_centre AS "centreName", learner_registrar_id AS registrar
    ${includeLearnerDetails ? ', date_of_birth::text AS "dateOfBirth", COALESCE(passport_number, masked_identity_document_number) AS passport' : ""}` : "";
  const { rows } = await db.query(`
    WITH matches AS (
      SELECT ${reference} AS reference, ${name} AS name, ${summary} AS summary,
        (${date})::text AS date, ${statusColumn} AS status${certificateFields},
        row_number() OVER (ORDER BY ${order}) AS position
      FROM ${source}
      WHERE ${where}
    ), page AS (
      SELECT * FROM matches ORDER BY position LIMIT $${values.length + 1} OFFSET $${values.length + 2}
    )
    SELECT (SELECT count(*)::integer FROM matches) AS total,
      COALESCE((SELECT jsonb_agg(to_jsonb(page) - 'position' ORDER BY position) FROM page), '[]'::jsonb) AS records`,
  [...values, limit, (page - 1) * limit]);
  return { ...rows[0], page, limit };
}

export async function readAdminRoute(url, actor) {
  const key = url.pathname.slice("/api/admin/".length);
  if (!registers.has(key) && key !== "overview" && key !== "search" && key !== "programmes") {
    return reply(404, { error: "Unknown admin endpoint." });
  }
  const reference = url.searchParams.get("reference")?.trim() ?? "";
  const q = url.searchParams.get("q")?.trim() ?? "";
  const status = url.searchParams.get("status") ?? "";
  const page = Number(url.searchParams.get("page") ?? 1);
  const limit = Number(url.searchParams.get("limit") ?? 20);
  const filters = Object.fromEntries(["programme", "level", "centre", "month", "admission", "payment", "renewals", "period"]
    .map((key) => [key, url.searchParams.get(key)?.trim() ?? ""]));
  const exporting = url.searchParams.get("export") === "1";
  if (reference.length > 120 || q.length > 120 || reference.includes("\0") || q.includes("\0")
    || (status && !registers.get(key)?.statuses.includes(status))
    || Object.values(filters).some((value) => value.length > 200 || value.includes("\0"))
    || (filters.month && !/^\d{4}-(0[1-9]|1[0-2])$/.test(filters.month))
    || !Number.isInteger(page) || page < 1 || page > 10_000
    || !Number.isInteger(limit) || limit < 1 || limit > 50) {
    return reply(400, { error: "Check the register filters and try again." });
  }
  if (exporting) {
    if (!hasPermission(actor, `${key}.manage`)) return reply(403, { error: "Your role does not allow exporting this register." });
    if (!registers.has(key)) return reply(400, { error: "Choose a register to export." });
    return readPage(key, q, status, page, limit, filters, {
      exporting: true, workbook: key === "certificates" && url.searchParams.get("format") === "xlsx",
    });
  }

  if (key === "overview") return reply(200, { totals: await readOverview() });
  if (key === "search") {
    const results = q ? await Promise.all([...registers.keys(), "programmes"].map(async (register) => {
      const { records } = await readPage(register, q, "", 1, 3);
      return records.map((record) => ({ register, ...record }));
    })) : [];
    return reply(200, { results: results.flat() });
  }
  if (reference && registers.has(key)) {
    const { type } = registers.get(key);
    const result = await findRecord(type, reference, reference, { liveOnly: true });
    return result.record ? reply(200, { record: result }) : reply(404, { error: "Record not found." });
  }
  if (reference && key === "programmes") {
    const record = await findProgramme(registerPool(), reference);
    return record ? reply(200, { record }) : reply(404, { error: "Record not found." });
  }
  const result = await readPage(key, q, status, page, limit, filters, { includeLearnerDetails: hasPermission(actor, `${key}.manage`) });
  if (key === "certificates" && url.searchParams.get("choices") === "1") {
    const { rows: [choices] } = await registerPool().query(`
      SELECT array_agg(DISTINCT qualification_code ORDER BY qualification_code) FILTER (WHERE qualification_code IS NOT NULL) AS programme,
        array_agg(DISTINCT qualification_level ORDER BY qualification_level) FILTER (WHERE qualification_level IS NOT NULL) AS level,
        array_agg(DISTINCT centre ORDER BY centre) FILTER (WHERE centre IS NOT NULL) AS centre,
        array_agg(DISTINCT month ORDER BY month DESC) AS month
      FROM (SELECT qualification_code, qualification_level, COALESCE(centre_id, delivery_centre) AS centre,
        to_char(issue_date, 'YYYY-MM') AS month FROM aipq.certificates WHERE NOT is_demo AND deleted_at IS NULL) certificates`);
    result.choices = choices;
  }
  if (key === "memberships" && url.searchParams.get("choices") === "1") {
    const { rows } = await registerPool().query(`
      SELECT name FROM aipq.membership_levels
      UNION SELECT membership_level AS name FROM aipq.memberships
      WHERE NOT is_demo AND deleted_at IS NULL AND membership_level IS NOT NULL
      ORDER BY name`);
    result.choices = { level: rows.map(row => row.name) };
  }
  return reply(200, result);
}

export async function dashboardDetails(url) {
  const requestedPeriod = url?.searchParams?.get("period")?.trim();
  const period = requestedPeriod || "6m";
  if (!["3m", "6m", "12m", "all"].includes(period)) {
    return reply(400, { error: "Choose a valid reporting period." });
  }
  const months = period === "3m" ? 3 : period === "12m" ? 12 : period === "6m" ? 6 : null;
  const db = registerPool();
  const trendQuery = months
    ? db.query(`
        WITH bounds AS (
          SELECT date_trunc('month', (now() AT TIME ZONE 'UTC')::date)::date AS end_month
        ),
        series AS (
          SELECT generate_series(
            (SELECT end_month FROM bounds) - (($1::int - 1) * interval '1 month'),
            (SELECT end_month FROM bounds),
            interval '1 month'
          )::date AS month_start
        )
        SELECT
          to_char(s.month_start, 'YYYY-MM') AS month,
          to_char(s.month_start, 'FMMon') AS label,
          to_char(s.month_start, 'FMMon YYYY') AS "fullLabel",
          count(c.reference_number)::int AS count
        FROM series s
        LEFT JOIN aipq.certificates c
          ON NOT c.is_demo AND c.deleted_at IS NULL
          AND c.issue_date >= s.month_start
          AND c.issue_date < (s.month_start + interval '1 month')::date
        GROUP BY s.month_start
        ORDER BY s.month_start
      `, [months])
    : db.query(`
        SELECT
          to_char(date_trunc('month', issue_date), 'YYYY-MM') AS month,
          to_char(date_trunc('month', issue_date), 'FMMon ''YY') AS label,
          to_char(date_trunc('month', issue_date), 'FMMon YYYY') AS "fullLabel",
          count(*)::int AS count
        FROM aipq.certificates
        WHERE NOT is_demo AND deleted_at IS NULL
        GROUP BY date_trunc('month', issue_date)
        ORDER BY date_trunc('month', issue_date)
      `);
  const comparisonQuery = months
    ? db.query(`
        WITH bounds AS (
          SELECT date_trunc('month', (now() AT TIME ZONE 'UTC')::date)::date AS end_month
        )
        SELECT
          count(*) FILTER (
            WHERE c.issue_date >= (bounds.end_month - (($1::int - 1) * interval '1 month'))::date
              AND c.issue_date < (bounds.end_month + interval '1 month')::date
          )::int AS "currentCount",
          count(*) FILTER (
            WHERE c.issue_date >= (bounds.end_month - (($1::int * 2 - 1) * interval '1 month'))::date
              AND c.issue_date < (bounds.end_month - (($1::int - 1) * interval '1 month'))::date
          )::int AS "previousCount"
        FROM aipq.certificates c
        CROSS JOIN bounds
        WHERE NOT c.is_demo AND c.deleted_at IS NULL
      `, [months])
    : Promise.resolve({ rows: [] });

  const [metrics, programmeCounts, trend, comparison, activity] = await Promise.all([
    db.query(`SELECT
      (SELECT count(*)::int FROM aipq.certificates WHERE NOT is_demo AND deleted_at IS NULL AND ${issuedThisWeek}) AS "issuedThisWeek",
      (SELECT count(*)::int FROM aipq.learning_centres WHERE NOT is_demo AND deleted_at IS NULL AND ${upcomingRenewals}) AS "renewalsDue",
      (SELECT count(*)::int FROM aipq.learning_centres WHERE NOT is_demo AND deleted_at IS NULL AND ${overdueApprovals}) AS "overdueApprovals",
      (SELECT count(*)::int FROM aipq.memberships WHERE NOT is_demo AND deleted_at IS NULL AND ${outstandingPayments}) AS "outstandingPayments",
      (SELECT count(*)::int FROM aipq.certificates WHERE NOT is_demo AND deleted_at IS NULL) AS "totalCertificates",
      (SELECT count(*)::int FROM aipq.learning_centres WHERE NOT is_demo AND deleted_at IS NULL AND status = 'approved') AS "activeCentres",
      (SELECT count(*)::int FROM aipq.learning_centres WHERE NOT is_demo AND deleted_at IS NULL AND status = 'suspended') AS "suspendedCentres"`),
    db.query(`SELECT c.qualification_code AS code, COALESCE(p.name, max(c.qualification_name)) AS name, count(*)::int AS total
      FROM aipq.certificates c
      LEFT JOIN aipq.programmes p ON p.code = c.qualification_code
      WHERE NOT c.is_demo AND c.deleted_at IS NULL
      GROUP BY c.qualification_code, p.name ORDER BY total DESC, code`),
    trendQuery,
    comparisonQuery,
    db.query(`
      SELECT a.sequence::text, a.event,
        COALESCE(c.learner_name, lc.name, m.name, p.name) AS "targetName"
      FROM aipq.admin_audit a
      LEFT JOIN aipq.certificates c
        ON a.event->>'register' = 'certificates' AND c.reference_number = a.event->>'target' AND NOT c.is_demo
      LEFT JOIN aipq.learning_centres lc
        ON a.event->>'register' = 'centres' AND lc.approval_id = a.event->>'target' AND NOT lc.is_demo
      LEFT JOIN aipq.memberships m
        ON a.event->>'register' = 'memberships' AND m.membership_number = a.event->>'target' AND NOT m.is_demo
      LEFT JOIN aipq.programmes p
        ON a.event->>'register' = 'programmes' AND p.code = a.event->>'target'
      ORDER BY a.sequence DESC
      LIMIT 8
    `),
  ]);

  const compareRow = comparison.rows[0];
  const changePercent = compareRow && compareRow.previousCount > 0
    ? Math.round(((compareRow.currentCount - compareRow.previousCount) / compareRow.previousCount) * 1000) / 10
    : null;

  return reply(200, {
    ...metrics.rows[0],
    period,
    serverTime: new Date().toISOString(),
    programmes: programmeCounts.rows,
    issuanceTrend: trend.rows,
    certificateComparison: compareRow
      ? { currentCount: compareRow.currentCount, previousCount: compareRow.previousCount, changePercent }
      : null,
    recentActivity: activity.rows,
  });
}
