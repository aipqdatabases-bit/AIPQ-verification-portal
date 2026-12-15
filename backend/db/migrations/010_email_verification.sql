ALTER TABLE aipq.admin_users
  ADD COLUMN email_verified_at timestamptz,
  ADD COLUMN legacy_email_access boolean NOT NULL DEFAULT false;

UPDATE aipq.admin_users SET legacy_email_access = true WHERE last_sign_in IS NOT NULL;

-- Keep retired challenges for the rolling send limit, including failed deliveries.
CREATE TABLE aipq.admin_email_verifications (
  id bytea PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES aipq.admin_users(id) ON DELETE CASCADE,
  email text NOT NULL,
  code_hash bytea NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '10 minutes',
  consumed_at timestamptz
);
CREATE INDEX ON aipq.admin_email_verifications (user_id, created_at);
CREATE INDEX ON aipq.admin_email_verifications (created_at);
