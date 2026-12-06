import pg from "pg";
import { centres, certificates, members } from "./demo-records.mjs";
import "../env.mjs";

async function seedDemoRegister(client) {
  const inserted = { certificates: 0, centres: 0, members: 0 };
  for (const [reference, certificate] of Object.entries(certificates)) {
    const [, program, year, sequence] = reference.split("/");
    const [, registrar, learnerProgram, learnerYear, learnerSequence] = certificate.learnerRef.split("/");
    const result = await client.query(
      `INSERT INTO aipq.certificates (
        reference_program_id, reference_year, reference_sequence,
        learner_registrar_id, learner_program_id, learner_year, learner_sequence,
        status, qualification_name, qualification_code, qualification_level, total_credits, issue_date, learner_name,
        masked_identity_document_number, delivery_centre, replacement_reference,
        supersede_reason, revocation_date, revocation_reason, is_demo
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, true)
      ON CONFLICT (reference_number) DO NOTHING`,
      [
        program, year, sequence, registrar, learnerProgram, learnerYear, learnerSequence,
        certificate.status, certificate.progName, certificate.progCode,
        certificate.level, certificate.credits, certificate.issued,
        certificate.name, certificate.passport, certificate.centre, certificate.supersededBy,
        certificate.supersedeReason, certificate.revokedOn, certificate.revokeReason,
      ],
    );
    if (!result.rowCount) continue;
    inserted.certificates += result.rowCount;

    for (const [index, subject] of certificate.subjects.entries()) {
      await client.query(
        `INSERT INTO aipq.transcript_subjects (
          certificate_reference, display_order, subject_code, subject_name, grade, credits
        ) VALUES ($1, $2, $3, $4, $5, $6)`,
        [reference, index + 1, subject.code, subject.name, subject.grade, subject.credits],
      );
    }
  }

  for (const [id, centre] of Object.entries(centres)) {
    const [, , country, sequence] = id.split("/");
    const result = await client.query(
      `INSERT INTO aipq.learning_centres (
        approval_country_code, approval_sequence, status, name, location, approved_since, approval_valid_through,
        delivery_scope, suspension_note, is_demo
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, true)
      ON CONFLICT (approval_id) DO NOTHING`,
      [country, sequence, centre.status, centre.name, centre.loc, centre.since, centre.through, centre.scope, centre.suspendNote],
    );
    inserted.centres += result.rowCount;
  }

  for (const [number, member] of Object.entries(members)) {
    const [, designation, year, sequence] = number.split("/");
    const result = await client.query(
      `INSERT INTO aipq.memberships (
        designation_id, membership_year, membership_sequence, status, name, membership_level, title, designatory_letters,
        member_since, inactive_note, is_demo
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, true)
      ON CONFLICT (membership_number) DO NOTHING`,
      [designation, year, sequence, member.status, member.name, member.tier, member.title, member.post, member.since, member.inactiveNote],
    );
    inserted.members += result.rowCount;
  }
  return inserted;
}

async function runSeed() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    console.error("Set DATABASE_URL before seeding demo records.");
    process.exitCode = 1;
    return;
  }

  const client = new pg.Client({
    connectionString,
    connectionTimeoutMillis: 5_000,
    statement_timeout: 15_000,
  });

  try {
    await client.connect();
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(854431, 1)");
    const inserted = await seedDemoRegister(client);
    await client.query("COMMIT");
    console.log(
      `Demo records inserted (${inserted.certificates} certificates, ${inserted.centres} centres, ${inserted.members} memberships).`,
    );
  } catch (error) {
    // Closing the session rolls the transaction back if it has not committed.
    const code = typeof error?.code === "string" && /^[A-Z0-9_]{1,32}$/.test(error.code)
      ? ` (${error.code})`
      : "";
    const hint = ["42703", "42P01", "3F000"].includes(error?.code)
      ? " Apply the database migrations first."
      : "";
    console.error(`Demo seed failed${code}.${hint}`);
    process.exitCode = 1;
  } finally {
    await client.end();
  }
}

await runSeed();
