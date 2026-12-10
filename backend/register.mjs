import { Pool } from "pg";

let pool;

export function registerPool() {
  if (pool) return pool;

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is missing.");

  pool = new Pool({
    connectionString,
    max: 5,
    connectionTimeoutMillis: 5_000,
    statement_timeout: 5_000,
  });
  pool.on("error", () => {
    console.error("An idle verification database connection failed.");
  });
  return pool;
}

export async function closeRegisterPool() {
  await pool?.end();
}

export async function findRecord(type, id, value, { liveOnly = false } = {}) {
  const pool = registerPool();
  switch (type) {
    case "cert": {
      const { rows } = await pool.query(
        `SELECT certificate.is_demo, jsonb_strip_nulls(jsonb_build_object(
          'status', certificate.status,
          'progName', certificate.qualification_name,
          'progCode', certificate.qualification_code,
          'level', certificate.qualification_level,
          'credits', certificate.total_credits,
          'overallResult', certificate.overall_result,
          'issued', to_char(certificate.issue_date, 'YYYY-MM-DD'),
          'learnerRef', certificate.learner_reference,
          'name', certificate.learner_name,
          'passport', certificate.masked_identity_document_number,
          'centre', COALESCE(centre.name, certificate.delivery_centre),
          'supersededBy', certificate.replacement_reference,
          'supersedeReason', certificate.supersede_reason,
          'revokedOn', to_char(certificate.revocation_date, 'YYYY-MM-DD'),
          'revokeReason', certificate.revocation_reason,
          'subjects', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
              'code', subject.subject_code,
              'name', subject.subject_name,
              'grade', subject.grade,
              'credits', subject.credits
            ) ORDER BY subject.display_order)
            FROM aipq.transcript_subjects AS subject
            WHERE subject.certificate_reference = certificate.reference_number
          ), '[]'::jsonb)
        )) AS record
        FROM aipq.certificates AS certificate
        LEFT JOIN aipq.learning_centres AS centre ON centre.approval_id = certificate.centre_id AND NOT centre.is_demo
        WHERE certificate.reference_number = $1 AND certificate.deleted_at IS NULL AND (NOT $2 OR NOT certificate.is_demo)`,
        [id, liveOnly],
      );
      const match = rows[0];
      return { type, id, record: match?.record, isDemo: match?.is_demo || undefined };
    }

    case "centre": {
      const name = value.replace(/\s+/g, " ");
      const { rows } = await pool.query(
        `SELECT approval_id, is_demo, jsonb_strip_nulls(jsonb_build_object(
          'status', status,
          'name', name,
          'loc', location,
          'since', approved_since,
          'through', approval_valid_through,
          'scope', delivery_scope,
          'suspendNote', suspension_note
        )) AS record
        FROM aipq.learning_centres
        WHERE (approval_id = $1
          OR (NOT $3 AND strpos(lower(regexp_replace(name, '[[:space:]]+', ' ', 'g')), lower($2)) > 0))
          AND deleted_at IS NULL AND (NOT $3 OR NOT is_demo)
        ORDER BY (approval_id = $1) DESC, is_demo, approval_id
        LIMIT 1`,
        [id, name, liveOnly],
      );
      const match = rows[0];
      return {
        type,
        id: match?.approval_id ?? value,
        record: match?.record,
        isDemo: match?.is_demo || undefined,
      };
    }

    case "member": {
      const { rows } = await pool.query(
        `SELECT is_demo, jsonb_strip_nulls(jsonb_build_object(
          'status', status,
          'name', name,
          'tier', membership_level,
          'title', title,
          'post', designatory_letters,
          'since', member_since,
          'inactiveNote', inactive_note
        )) AS record
        FROM aipq.memberships
        WHERE membership_number = $1 AND deleted_at IS NULL AND (NOT $2 OR NOT is_demo)`,
        [id, liveOnly],
      );
      const match = rows[0];
      return { type, id, record: match?.record, isDemo: match?.is_demo || undefined };
    }
  }
}
