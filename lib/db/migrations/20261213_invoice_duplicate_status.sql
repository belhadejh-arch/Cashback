ALTER TABLE invoice_duplicate_attempts
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'rejected';
