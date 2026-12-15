-- Inactive and unknown addresses also receive a challenge with no linked user.
CREATE TABLE aipq.admin_password_recovery (
  id bytea PRIMARY KEY,
  user_id uuid REFERENCES aipq.admin_users(id) ON DELETE CASCADE,
  email_hash bytea NOT NULL,
  ip_hash bytea NOT NULL,
  code_hash bytea NOT NULL,
  attempts int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  expires_at timestamptz NOT NULL DEFAULT clock_timestamp() + interval '10 minutes',
  grant_hash bytea UNIQUE,
  consumed_at timestamptz
);
CREATE INDEX ON aipq.admin_password_recovery(email_hash, created_at);
CREATE INDEX ON aipq.admin_password_recovery(ip_hash, created_at);
CREATE INDEX ON aipq.admin_password_recovery(user_id);
CREATE INDEX ON aipq.admin_password_recovery(created_at);
