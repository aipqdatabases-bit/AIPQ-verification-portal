ALTER TABLE aipq.admin_sessions
  ADD COLUMN prompt_password_change boolean NOT NULL DEFAULT false,
  ADD COLUMN password_attempts integer NOT NULL DEFAULT 0,
  ADD COLUMN password_attempts_until timestamptz;
