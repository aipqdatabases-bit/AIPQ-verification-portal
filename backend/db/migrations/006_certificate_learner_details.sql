ALTER TABLE aipq.certificates
  ADD COLUMN date_of_birth date CHECK (date_of_birth <= issue_date),
  ADD COLUMN passport_number text CHECK (char_length(passport_number) BETWEEN 1 AND 64);
