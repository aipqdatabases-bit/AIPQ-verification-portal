import { timingSafeEqual } from "node:crypto";
import { findRecord, registerPool } from "./register.mjs";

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

const catalogue = `SELECT DISTINCT ON (qualification_code) qualification_code AS reference,
  qualification_name AS name, qualification_level AS summary, issue_date AS date
  FROM aipq.certificates WHERE NOT is_demo
  ORDER BY qualification_code, issue_date DESC, reference_number`;

export function authorizeAdmin(headers) {
  const expected = process.env.ADMIN_API_TOKEN;
  const provided = headers["x-aipq-admin-token"];
  return typeof expected === "string" && /^[a-f0-9]{64}$/.test(expected)
    && typeof provided === "string" && /^[a-f0-9]{64}$/.test(provided)
    && timingSafeEqual(Buffer.from(expected), Buffer.from(provided));
}

function reply(status, body) {
  return { status, body };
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

async function readPage(key, q, status, page, limit) {
  const register = registers.get(key);
  const source = register ? `aipq.${register.table}` : `(${catalogue}) AS catalogue`;
  const { reference, name, summary, date, order } = register ?? {
    reference: "reference", name: "name", summary: "summary", date: "date", order: "reference",
  };
  const statusColumn = register ? "status" : "NULL::text";
  const conditions = register ? "NOT is_demo AND ($2 = '' OR status = $2)" : "$2 = ''";
  const { rows } = await registerPool().query(`
    WITH matches AS (
      SELECT ${reference} AS reference, ${name} AS name, ${summary} AS summary,
        (${date})::text AS date, ${statusColumn} AS status,
        row_number() OVER (ORDER BY ${order}) AS position
      FROM ${source}
      WHERE ${conditions} AND ($1 = '' OR strpos(lower(${reference}), lower($1)) > 0
        OR strpos(lower(${name}), lower($1)) > 0 OR strpos(lower(${summary}), lower($1)) > 0)
    ), page AS (
      SELECT * FROM matches ORDER BY position LIMIT $3 OFFSET $4
    )
    SELECT (SELECT count(*)::integer FROM matches) AS total,
      COALESCE((SELECT jsonb_agg(to_jsonb(page) - 'position' ORDER BY position) FROM page), '[]'::jsonb) AS records`,
  [q, status, limit, (page - 1) * limit]);
  return { ...rows[0], page, limit };
}

export async function readAdminRoute(url) {
  const key = url.pathname.slice("/api/admin/".length);
  if (!registers.has(key) && key !== "overview" && key !== "search" && key !== "programmes") {
    return reply(404, { error: "Unknown admin endpoint." });
  }
  const reference = url.searchParams.get("reference")?.trim() ?? "";
  const q = url.searchParams.get("q")?.trim() ?? "";
  const status = url.searchParams.get("status") ?? "";
  const page = Number(url.searchParams.get("page") ?? 1);
  const limit = Number(url.searchParams.get("limit") ?? 20);
  if (reference.length > 120 || q.length > 120 || reference.includes("\0") || q.includes("\0")
    || (status && !registers.get(key)?.statuses.includes(status))
    || !Number.isInteger(page) || page < 1 || page > 10_000
    || !Number.isInteger(limit) || limit < 1 || limit > 50) {
    return reply(400, { error: "Check the register filters and try again." });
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
  return reply(200, await readPage(key, q, status, page, limit));
}
