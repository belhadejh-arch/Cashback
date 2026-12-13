ALTER TABLE admin_users
  ADD COLUMN IF NOT EXISTS country text;

ALTER TABLE admin_users
  ADD COLUMN IF NOT EXISTS last_login_at timestamptz;
