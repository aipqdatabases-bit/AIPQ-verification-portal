CREATE TABLE aipq.admin_users (
  id uuid PRIMARY KEY,
  email text NOT NULL UNIQUE CHECK (email = lower(btrim(email))),
  role text NOT NULL CHECK (role IN ('admin', 'staff')),
  password_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE aipq.admin_sessions (
  token_hash bytea PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES aipq.admin_users (id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);

CREATE INDEX ON aipq.admin_sessions (expires_at);

CREATE TABLE aipq.admin_login_attempts (
  email_hash bytea PRIMARY KEY,
  attempts integer NOT NULL,
  expires_at timestamptz NOT NULL
);

CREATE INDEX ON aipq.admin_login_attempts (expires_at);
