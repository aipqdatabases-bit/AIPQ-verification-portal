ALTER TABLE aipq.certificates ADD COLUMN is_demo boolean NOT NULL DEFAULT false;
ALTER TABLE aipq.learning_centres ADD COLUMN is_demo boolean NOT NULL DEFAULT false;
ALTER TABLE aipq.memberships ADD COLUMN is_demo boolean NOT NULL DEFAULT false;
