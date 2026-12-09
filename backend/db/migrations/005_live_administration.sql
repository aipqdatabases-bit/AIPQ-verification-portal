CREATE TABLE aipq.programmes (
  code text PRIMARY KEY,
  name text NOT NULL,
  level text,
  subjects jsonb NOT NULL DEFAULT '[]',
  grades text[] NOT NULL DEFAULT '{}',
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO aipq.programmes (code, name, level)
SELECT DISTINCT ON (qualification_code) qualification_code, qualification_name, qualification_level
FROM aipq.certificates
WHERE NOT is_demo
ORDER BY qualification_code, issue_date DESC, reference_number;

ALTER TABLE aipq.learning_centres
  ADD COLUMN registrar_code text,
  ADD COLUMN contact_name text,
  ADD COLUMN contact_email text;

ALTER TABLE aipq.certificates
  ADD COLUMN centre_id text REFERENCES aipq.learning_centres (approval_id),
  ADD COLUMN transcript_grade_scale text[],
  ADD COLUMN issue_key text;

CREATE UNIQUE INDEX ON aipq.certificates (issue_key) WHERE issue_key IS NOT NULL;
CREATE INDEX ON aipq.certificates (centre_id);

UPDATE aipq.certificates c SET centre_id = matched.approval_id
FROM (
  SELECT name, min(approval_id) AS approval_id FROM aipq.learning_centres
  WHERE NOT is_demo GROUP BY name HAVING count(*) = 1
) AS matched
WHERE NOT c.is_demo AND c.delivery_centre = matched.name;

CREATE TABLE aipq.membership_levels (
  name text PRIMARY KEY,
  designation text NOT NULL CHECK (designation ~ '^[FA][A-Z0-9]+$')
);

INSERT INTO aipq.membership_levels VALUES ('Fellow Member', 'FM'), ('Associate Member', 'AM');

ALTER TABLE aipq.memberships
  ADD COLUMN contact_email text,
  ADD COLUMN admission text CHECK (admission IN ('programme', 'experience')),
  ADD COLUMN programme_code text REFERENCES aipq.programmes (code),
  ADD COLUMN centre_id text REFERENCES aipq.learning_centres (approval_id),
  ADD COLUMN credential_reference text REFERENCES aipq.certificates (reference_number),
  ADD COLUMN expires_on date,
  ADD COLUMN payment_status text CHECK (payment_status IN ('paid', 'due', 'overdue', 'waived'));

ALTER TABLE aipq.admin_users
  ADD COLUMN active boolean NOT NULL DEFAULT true,
  ADD COLUMN last_sign_in timestamptz;

CREATE TABLE aipq.audit_head (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  sequence bigint NOT NULL,
  hash text NOT NULL
);

INSERT INTO aipq.audit_head (sequence, hash) VALUES (0, repeat('0', 64));

CREATE TABLE aipq.admin_audit (
  sequence bigint PRIMARY KEY,
  event jsonb NOT NULL,
  previous_hash text NOT NULL,
  hash text NOT NULL
);

CREATE FUNCTION aipq.reject_audit_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Audit entries are append-only.';
END;
$$;

CREATE TRIGGER audit_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON aipq.admin_audit
FOR EACH STATEMENT EXECUTE FUNCTION aipq.reject_audit_change();
