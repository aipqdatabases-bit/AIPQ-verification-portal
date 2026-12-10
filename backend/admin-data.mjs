import { registerPool } from "./register.mjs";

export class InputError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

export const reply = (status, body, headers) => ({ status, body, headers });

export function requireInput(condition, message, status) {
  if (!condition) throw new InputError(message, status);
}

export function field(value, label, { max = 200, optional = false, pattern } = {}) {
  if (value == null && optional) return "";
  requireInput(typeof value === "string", `Enter ${label}.`);
  const text = value.trim();
  if (!text && optional) return "";
  requireInput(text && text.length <= max && !text.includes("\0") && (!pattern || pattern.test(text)), `Enter a valid ${label}.`);
  return text;
}

export function dateField(value, label) {
  const date = field(value, label, { pattern: /^\d{4}-\d{2}-\d{2}$/ });
  const parsed = new Date(date);
  requireInput(date.slice(0, 4) !== "0000" && Number.isFinite(+parsed) && parsed.toISOString().slice(0, 10) === date, `Enter a valid ${label}.`);
  return date;
}

export async function transaction(run, { serialize = false, preview = false } = {}) {
  const client = await registerPool().connect();
  try {
    await client.query("BEGIN");
    if (serialize) await client.query("SELECT pg_advisory_xact_lock(854431, 1)");
    const result = await run(client);
    await client.query(preview ? "ROLLBACK" : "COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

export async function appendAudit(client, actor, register, action, target, detail = {}) {
  await client.query(`
    WITH head AS (SELECT sequence, hash FROM aipq.audit_head WHERE singleton FOR UPDATE),
    event AS (
      SELECT sequence + 1 AS sequence, hash AS previous_hash,
        jsonb_build_object('actor', $1::text, 'register', $2::text, 'action', $3::text,
          'target', $4::text, 'detail', $5::jsonb,
          'at', to_char(clock_timestamp() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')) AS event
      FROM head
    ), inserted AS (
      INSERT INTO aipq.admin_audit (sequence, previous_hash, hash, event)
      SELECT sequence, previous_hash,
        encode(sha256(convert_to(jsonb_build_array(sequence, previous_hash, event)::text, 'UTF8')), 'hex'), event FROM event
      RETURNING sequence, hash
    )
    UPDATE aipq.audit_head SET sequence = inserted.sequence, hash = inserted.hash FROM inserted WHERE singleton
  `, [actor, register, action, target, JSON.stringify(detail)]);
}

function csvCell(value) {
  const text = value == null ? "" : String(value);
  const safe = /^\s*[=+\-@]|^[\t\r\n]/.test(text) ? "'" + text : text;
  return '"' + safe.replaceAll('"', '""') + '"';
}

export function csvReply(name, columns, rows) {
  const csv = [columns, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
  return reply(200, "\uFEFF" + csv, {
    "Content-Type": "text/csv; charset=utf-8",
    "Content-Disposition": `attachment; filename="aipq-${name}.csv"`,
  });
}

export async function readAudit(url) {
  if (url.searchParams.get("check") === "1") {
    const { rows: [result] } = await registerPool().query(`
      WITH chain AS (
        SELECT sequence, hash, previous_hash, event,
          lag(hash, 1, repeat('0', 64)) OVER (ORDER BY sequence) AS expected_previous,
          row_number() OVER (ORDER BY sequence) AS expected_sequence
        FROM aipq.admin_audit
      ), errors AS (
        SELECT min(sequence) AS first_error FROM chain WHERE sequence <> expected_sequence OR previous_hash <> expected_previous
          OR hash <> encode(sha256(convert_to(jsonb_build_array(sequence, previous_hash, event)::text, 'UTF8')), 'hex')
      )
      SELECT first_error::text AS "firstError", head.sequence::text AS count,
        (first_error IS NULL AND head.sequence = (SELECT count(*) FROM chain)
          AND head.hash = COALESCE((SELECT hash FROM chain ORDER BY sequence DESC LIMIT 1), repeat('0', 64))) AS valid
      FROM aipq.audit_head head CROSS JOIN errors WHERE head.singleton
    `);
    return reply(200, result);
  }
  const register = field(url.searchParams.get("register"), "register", { optional: true, max: 40 });
  const q = field(url.searchParams.get("q"), "audit search", { optional: true, max: 120 });
  const target = field(url.searchParams.get("target"), "target", { optional: true, max: 254 });
  const exporting = url.searchParams.get("export") === "1";
  const page = Number(url.searchParams.get("page") || 1);
  requireInput(Number.isSafeInteger(page) && page > 0 && page <= 10000, "Choose a valid audit page.");
  const pageSize = Number(url.searchParams.get("limit") ?? 50);
  requireInput(Number.isSafeInteger(pageSize) && pageSize >= 1 && pageSize <= 50, "Choose a valid audit page size.");
  const { rows } = await registerPool().query(`
    SELECT sequence::text, hash, event FROM aipq.admin_audit
    WHERE ($1 = '' OR event->>'register' = $1) AND ($3 = '' OR event->>'target' = $3)
      AND ($2 = '' OR strpos(lower(event::text), lower($2)) > 0)
    ORDER BY aipq.admin_audit.sequence DESC LIMIT $4 OFFSET $5
  `, [register, q, target, exporting ? null : pageSize + 1, exporting ? 0 : (page - 1) * pageSize]);
  if (exporting) return csvReply("audit", ["sequence", "action", "register", "target", "actor", "at", "details", "hash"],
    rows.map(({ sequence, hash, event }) => [sequence, event.action, event.register, event.target, event.actor, event.at, JSON.stringify(event.detail), hash]));
  return reply(200, { entries: rows.slice(0, pageSize), hasMore: rows.length > pageSize });
}
