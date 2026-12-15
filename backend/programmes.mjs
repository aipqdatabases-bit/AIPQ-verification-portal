export async function findProgramme(db, reference, { allowImported = true } = {}) {
  const { rows: [programme] } = await db.query(`SELECT code AS reference, name, level, subjects, grades, grade_scales AS "gradeScales", xmin::text AS version
    FROM aipq.programmes WHERE code = $1 AND deleted_at IS NULL`, [reference]);
  if (programme || !allowImported) return programme;

  // Older certificate imports can have a programme code without a catalogue entry.
  const { rows: [imported] } = await db.query(`SELECT qualification_code AS reference, qualification_name AS name,
    qualification_level AS level, '[]'::jsonb AS subjects, '{}'::text[] AS grades,
    'imported:' || xmin::text || ':' || reference_number AS version
    FROM aipq.certificates
    WHERE qualification_code = $1 AND NOT is_demo AND deleted_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM aipq.programmes WHERE code = $1)
    ORDER BY issue_date DESC, reference_number LIMIT 1`, [reference]);
  return imported;
}
