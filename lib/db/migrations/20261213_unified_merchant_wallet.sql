ALTER TABLE wallets
  ADD COLUMN IF NOT EXISTS wallet_balance numeric(14, 2) NOT NULL DEFAULT 0;

UPDATE wallets
SET wallet_balance = COALESCE(funded_balance, 0) + COALESCE(payout_balance, 0);

-- Keep the legacy projection compatible without counting the same balance twice.
UPDATE wallets
SET funded_balance = wallet_balance,
    payout_balance = 0;
