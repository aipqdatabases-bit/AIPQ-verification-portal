import { timingSafeEqual } from "node:crypto";
import { validSecret } from "./admin-accounts.mjs";
import { findRecord, registerPool } from "./register.mjs";
import { csvReply, reply } from "./admin-data.mjs";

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
    (SELECT max(issue_date) FROM aipq.certificates WHERE qualification_code = p.code AND NOT is_demo) AS date
  FROM aipq.programmes p
  UNION ALL SELECT * FROM (
    SELECT DISTINCT ON (qualification_code) qualification_code, qualification_name, qualification_level, issue_date
    FROM aipq.certificates c WHERE NOT is_demo AND NOT EXISTS (SELECT 1 FROM aipq.programmes WHERE code = c.qualification_code)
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
      FROM aipq.${table} WHERE NOT is_demo GROUP BY status`);
    return [key, Object.fromEntries(rows.map(({ status, count }) => [status, count]))];
  }));
  return Object.fromEntries(totals);
}

const certificateCsvColumns = ["reference", "name", "programme", "centre", "date", "registrar", "grades", "maskedIdentity", "overallResult", "status"];
const issuedThisWeek = "issue_date BETWEEN date_trunc('week', now() AT TIME ZONE 'UTC')::date AND (now() AT TIME ZONE 'UTC')::date";
const upcomingRenewals = `status = 'approved' AND (CASE
    WHEN approval_valid_through ~ '^\\d{4}-\\d{2}-\\d{2}$' THEN approval_valid_through
    WHEN approval_valid_through ~* '^(January|February|March|April|May|June|July|August|September|October|November|December) [1-9][0-9]{3}$'
      THEN (to_date(approval_valid_through, 'FMMonth YYYY') + interval '1 month - 1 day')::date::text
  END) BETWEEN current_date::text AND (current_date + 90)::text`;
const outstandingPayments = "payment_status IN ('due', 'overdue')";

async function readPage(key, q, status, page, limit, filters = {}, exporting = false) {
  const register = registers.get(key);
  const source = register ? `aipq.${register.table}` : `(${catalogue}) AS catalogue`;
  const { reference, name, summary, date, order } = register ?? {
    reference: "reference", name: "name", summary: "summary", date: "date", order: "reference",
  };
  const statusColumn = register ? "status" : "NULL::text";
  const conditions = [register ? "NOT is_demo AND ($2 = '' OR status = $2)" : "$2 = ''"];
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
  const where = `${conditions.join(" AND ")} AND ($1 = '' OR strpos(lower(${reference}), lower($1)) > 0
    OR strpos(lower(${name}), lower($1)) > 0 OR strpos(lower(${summary}), lower($1)) > 0)`;
  const db = registerPool();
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
  const { rows } = await registerPool().query(`
    WITH matches AS (
      SELECT ${reference} AS reference, ${name} AS name, ${summary} AS summary,
        (${date})::text AS date, ${statusColumn} AS status,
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
    if (actor.role !== "admin") return reply(403, { error: "Administrator access is required." });
    if (!registers.has(key)) return reply(400, { error: "Choose a register to export." });
    return readPage(key, q, status, page, limit, filters, true);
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
  return reply(200, await readPage(key, q, status, page, limit, filters));
}

export async function dashboardDetails() {
  const db = registerPool();
  const [metrics, programmeCounts] = await Promise.all([
    db.query(`SELECT
      (SELECT count(*)::int FROM aipq.certificates WHERE NOT is_demo AND ${issuedThisWeek}) AS "issuedThisWeek",
      (SELECT count(*)::int FROM aipq.learning_centres WHERE NOT is_demo AND ${upcomingRenewals}) AS "renewalsDue",
      (SELECT count(*)::int FROM aipq.memberships WHERE NOT is_demo AND ${outstandingPayments}) AS "outstandingPayments"`),
    db.query(`SELECT qualification_code AS code, count(*)::int AS total FROM aipq.certificates WHERE NOT is_demo
      GROUP BY qualification_code ORDER BY total DESC, code LIMIT 12`),
  ]);
  return reply(200, { ...metrics.rows[0], programmes: programmeCounts.rows });
}
