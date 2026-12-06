ALTER TABLE aipq.transcript_subjects DROP CONSTRAINT transcript_subjects_certificate_reference_fkey;

ALTER TABLE aipq.certificates DROP CONSTRAINT certificates_pkey;
ALTER TABLE aipq.certificates RENAME COLUMN reference_number TO legacy_reference_number;
ALTER TABLE aipq.certificates RENAME COLUMN learner_reference TO legacy_learner_reference;
ALTER TABLE aipq.certificates
  ALTER COLUMN legacy_reference_number DROP NOT NULL,
  ALTER COLUMN legacy_learner_reference DROP NOT NULL,
  ALTER COLUMN qualification_level DROP NOT NULL,
  ALTER COLUMN total_credits DROP NOT NULL,
  ALTER COLUMN masked_identity_document_number DROP NOT NULL,
  ALTER COLUMN delivery_centre DROP NOT NULL,
  ADD COLUMN identifier_prefix text NOT NULL DEFAULT 'AIPQ' CHECK (identifier_prefix = 'AIPQ'),
  ADD COLUMN reference_program_id text,
  ADD COLUMN reference_year text,
  ADD COLUMN reference_sequence text,
  ADD COLUMN learner_registrar_id text,
  ADD COLUMN learner_program_id text,
  ADD COLUMN learner_year text,
  ADD COLUMN learner_sequence text,
  ADD COLUMN overall_result text,
  ADD COLUMN reference_number text GENERATED ALWAYS AS (
    COALESCE(legacy_reference_number,
      identifier_prefix || '/' || reference_program_id || '/' || reference_year || '/' || reference_sequence)
  ) STORED PRIMARY KEY,
  ADD COLUMN learner_reference text GENERATED ALWAYS AS (
    COALESCE(legacy_learner_reference,
      identifier_prefix || '/' || learner_registrar_id || '/' || learner_program_id || '/' || learner_year || '/' || learner_sequence)
  ) STORED,
  ADD CONSTRAINT certificate_identifier_parts CHECK (
    CASE WHEN legacy_reference_number IS NOT NULL THEN
      num_nonnulls(reference_program_id, reference_year, reference_sequence) = 0
    ELSE
      (reference_program_id ~ '^[A-Z0-9]+$'
        AND reference_year ~ '^[0-9]{4}$' AND reference_year = to_char(issue_date, 'YYYY')
        AND reference_sequence ~ '^[0-9]+$') IS TRUE
    END
  ),
  ADD CONSTRAINT learner_identifier_parts CHECK (
    num_nonnulls(learner_registrar_id, learner_program_id, learner_year, learner_sequence) = 0
    OR (legacy_learner_reference IS NULL AND (
      learner_registrar_id ~ '^[A-Z0-9]+$' AND learner_program_id ~ '^[A-Z0-9]+$'
      AND learner_year ~ '^[0-9]{4}$' AND learner_sequence ~ '^[0-9]+$') IS TRUE)
  );

ALTER TABLE aipq.transcript_subjects
  ALTER COLUMN subject_code DROP NOT NULL,
  ALTER COLUMN credits DROP NOT NULL,
  ADD CONSTRAINT transcript_subjects_certificate_reference_fkey
    FOREIGN KEY (certificate_reference) REFERENCES aipq.certificates (reference_number);

ALTER TABLE aipq.learning_centres DROP CONSTRAINT learning_centres_pkey;
ALTER TABLE aipq.learning_centres RENAME COLUMN approval_id TO legacy_approval_id;
ALTER TABLE aipq.learning_centres
  ALTER COLUMN legacy_approval_id DROP NOT NULL,
  ADD COLUMN identifier_prefix text NOT NULL DEFAULT 'AIPQ' CHECK (identifier_prefix = 'AIPQ'),
  ADD COLUMN approval_country_code text,
  ADD COLUMN approval_sequence text,
  ADD COLUMN approval_id text GENERATED ALWAYS AS (
    COALESCE(legacy_approval_id, identifier_prefix || '/CTR/' || approval_country_code || '/' || approval_sequence)
  ) STORED PRIMARY KEY,
  ADD CONSTRAINT centre_identifier_parts CHECK (
    CASE WHEN legacy_approval_id IS NOT NULL THEN
      num_nonnulls(approval_country_code, approval_sequence) = 0
    ELSE
      (approval_country_code ~ '^[A-Z]{2}$'
        AND approval_sequence ~ '^[0-9]{5}$' AND approval_sequence <> '00000') IS TRUE
    END
  );

ALTER TABLE aipq.memberships DROP CONSTRAINT memberships_pkey;
ALTER TABLE aipq.memberships RENAME COLUMN membership_number TO legacy_membership_number;
ALTER TABLE aipq.memberships
  ALTER COLUMN legacy_membership_number DROP NOT NULL,
  ADD COLUMN identifier_prefix text NOT NULL DEFAULT 'AIPQ' CHECK (identifier_prefix = 'AIPQ'),
  ADD COLUMN designation_id text,
  ADD COLUMN membership_year text,
  ADD COLUMN membership_sequence text,
  ADD COLUMN membership_number text GENERATED ALWAYS AS (
    COALESCE(legacy_membership_number, identifier_prefix || '/' || designation_id || '/' || membership_year || '/' || membership_sequence)
  ) STORED PRIMARY KEY,
  ADD CONSTRAINT membership_identifier_parts CHECK (
    CASE WHEN legacy_membership_number IS NOT NULL THEN
      num_nonnulls(designation_id, membership_year, membership_sequence) = 0
    ELSE
      (designation_id ~ '^[FA][A-Z0-9]+$'
        AND membership_year ~ '^[0-9]{4}$' AND membership_sequence ~ '^[0-9]+$') IS TRUE
    END
  );

CREATE FUNCTION aipq.reject_identifier_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Issued identifiers cannot be changed.' USING ERRCODE = '23514';
END;
$$;

CREATE TRIGGER certificate_identifier_immutable AFTER UPDATE ON aipq.certificates FOR EACH ROW
  WHEN (OLD.reference_number IS DISTINCT FROM NEW.reference_number
    OR (OLD.learner_reference IS NOT NULL AND OLD.learner_reference IS DISTINCT FROM NEW.learner_reference))
  EXECUTE FUNCTION aipq.reject_identifier_change();

CREATE TRIGGER centre_identifier_immutable AFTER UPDATE ON aipq.learning_centres FOR EACH ROW
  WHEN (OLD.approval_id IS DISTINCT FROM NEW.approval_id)
  EXECUTE FUNCTION aipq.reject_identifier_change();

CREATE TRIGGER membership_identifier_immutable AFTER UPDATE ON aipq.memberships FOR EACH ROW
  WHEN (OLD.membership_number IS DISTINCT FROM NEW.membership_number)
  EXECUTE FUNCTION aipq.reject_identifier_change();
