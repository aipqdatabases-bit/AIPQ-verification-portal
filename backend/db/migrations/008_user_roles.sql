CREATE TABLE aipq.admin_roles (
  id text PRIMARY KEY,
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 60),
  description text NOT NULL DEFAULT '' CHECK (length(description) <= 240),
  permissions text[] NOT NULL DEFAULT '{}',
  builtin boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (permissions <@ ARRAY['certificates.manage', 'centres.manage', 'memberships.manage',
    'programmes.manage', 'import.run', 'audit.read', 'dashboard.read', 'users.manage']::text[]),
  CHECK (NOT ('import.run' = ANY(permissions)) OR permissions && ARRAY['certificates.manage', 'centres.manage', 'memberships.manage']::text[])
);

CREATE UNIQUE INDEX admin_roles_name_unique ON aipq.admin_roles (lower(btrim(name)));

INSERT INTO aipq.admin_roles (id, name, description, permissions, builtin) VALUES
  ('admin', 'Administrator', 'Full access to registers, reporting, imports, audit history, users and roles.',
    ARRAY['certificates.manage', 'centres.manage', 'memberships.manage', 'programmes.manage',
      'import.run', 'audit.read', 'dashboard.read', 'users.manage'], true),
  ('staff', 'Staff', 'Read-only access to the overview, live registers and record details.', '{}', true);

ALTER TABLE aipq.admin_users DROP CONSTRAINT admin_users_role_check;
ALTER TABLE aipq.admin_users ADD CONSTRAINT admin_users_role_fkey
  FOREIGN KEY (role) REFERENCES aipq.admin_roles (id);
