ALTER TABLE aipq.certificates ADD COLUMN deleted_at timestamptz;
ALTER TABLE aipq.learning_centres ADD COLUMN deleted_at timestamptz;
ALTER TABLE aipq.memberships ADD COLUMN deleted_at timestamptz;
ALTER TABLE aipq.programmes ADD COLUMN deleted_at timestamptz;
