ALTER TABLE invoices
  ADD COLUMN IF NOT EXISTS normalized_invoice_number text;

UPDATE invoices
SET normalized_invoice_number = NULLIF(
  upper(regexp_replace(btrim(invoice_number), '[[:space:]]+', '', 'g')),
  ''
)
WHERE normalized_invoice_number IS NULL
  AND invoice_number IS NOT NULL;

WITH source_state AS (
  SELECT (body #>> '{fields,json,stringValue}')::jsonb AS state
  FROM cashback_documents
  WHERE path = 'cashback/state'
),
needed_ids AS (
  SELECT DISTINCT claim->>'cid' AS id
  FROM source_state,
       jsonb_array_elements(COALESCE(state->'claims', '[]'::jsonb)) AS claim
  WHERE NULLIF(claim->>'cid', '') IS NOT NULL
),
source_customers AS (
  SELECT customer
  FROM source_state,
       jsonb_array_elements(COALESCE(state->'customers', '[]'::jsonb)) AS customer
)
INSERT INTO customers (id, name, email, phone, status, record)
SELECT
  customer->>'id',
  COALESCE(NULLIF(customer->>'name', ''), customer->>'id'),
  NULLIF(customer->>'email', ''),
  NULLIF(customer->>'phone', ''),
  COALESCE(NULLIF(customer->>'status', ''), 'active'),
  customer
FROM source_customers AS source
JOIN needed_ids ON needed_ids.id = source.customer->>'id'
ON CONFLICT (id) DO NOTHING;

WITH source_state AS (
  SELECT (body #>> '{fields,json,stringValue}')::jsonb AS state
  FROM cashback_documents
  WHERE path = 'cashback/state'
),
needed_ids AS (
  SELECT DISTINCT claim->>'mid' AS id
  FROM source_state,
       jsonb_array_elements(COALESCE(state->'claims', '[]'::jsonb)) AS claim
  WHERE NULLIF(claim->>'mid', '') IS NOT NULL
),
source_merchants AS (
  SELECT merchant
  FROM source_state,
       jsonb_array_elements(COALESCE(state->'merchants', '[]'::jsonb)) AS merchant
)
INSERT INTO merchants (id, name, status, country, city, phone, record)
SELECT
  merchant->>'id',
  COALESCE(NULLIF(merchant->>'name', ''), merchant->>'id'),
  COALESCE(NULLIF(merchant->>'status', ''), 'pending'),
  NULLIF(merchant->>'country', ''),
  NULLIF(COALESCE(merchant->>'city', merchant->>'wilaya'), ''),
  NULLIF(merchant->>'phone', ''),
  merchant
FROM source_merchants AS source
JOIN needed_ids ON needed_ids.id = source.merchant->>'id'
ON CONFLICT (id) DO NOTHING;

WITH source_state AS (
  SELECT (body #>> '{fields,json,stringValue}')::jsonb AS state
  FROM cashback_documents
  WHERE path = 'cashback/state'
),
source_claims AS (
  SELECT jsonb_array_elements(COALESCE(state->'claims', '[]'::jsonb)) AS claim
  FROM source_state
)
INSERT INTO invoices (
  id,
  customer_id,
  merchant_id,
  invoice_number,
  normalized_invoice_number,
  invoice_date,
  amount,
  currency,
  status,
  cashback_amount,
  image_path,
  image_hash,
  submitter_ip,
  reviewed_at,
  rejection_reason,
  record,
  created_at,
  updated_at
)
SELECT
  claim->>'id',
  claim->>'cid',
  claim->>'mid',
  NULLIF(btrim(COALESCE(claim->>'invoiceNumber', claim->>'no', '')), ''),
  NULLIF(
    upper(regexp_replace(btrim(COALESCE(claim->>'invoiceNumber', claim->>'no', '')), '[[:space:]]+', '', 'g')),
    ''
  ),
  CASE WHEN claim->>'date' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN (claim->>'date')::date ELSE NULL END,
  COALESCE(NULLIF(claim->>'amount', '')::numeric, 0),
  CASE WHEN merchant.country = 'Libya' THEN 'LYD' ELSE 'DZD' END,
  COALESCE(NULLIF(claim->>'status', ''), 'pending'),
  COALESCE(NULLIF(claim->>'cashback', '')::numeric, 0),
  photo.body #>> '{fields,objectPath,stringValue}',
  NULLIF(claim->>'imageHash', ''),
  NULLIF(claim->>'submitIp', ''),
  CASE WHEN claim->>'reviewedAt' ~ '^[0-9]{10,}$'
    THEN to_timestamp((claim->>'reviewedAt')::numeric / 1000)
    ELSE NULL
  END,
  NULLIF(COALESCE(claim->>'reason', claim->>'rejectionReason', ''), ''),
  claim,
  CASE WHEN claim->>'created' ~ '^[0-9]{10,}$'
    THEN to_timestamp((claim->>'created')::numeric / 1000)
    ELSE now()
  END,
  now()
FROM source_claims
JOIN customers AS customer ON customer.id = claim->>'cid'
JOIN merchants AS merchant ON merchant.id = claim->>'mid'
LEFT JOIN cashback_documents AS photo
  ON photo.path = 'photos/' || COALESCE(claim->>'photoId', '')
WHERE NULLIF(claim->>'id', '') IS NOT NULL
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS invoice_duplicate_attempts (
  id text PRIMARY KEY,
  original_invoice_id text NOT NULL REFERENCES invoices(id) ON DELETE RESTRICT,
  customer_id text NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
  merchant_id text NOT NULL REFERENCES merchants(id) ON DELETE RESTRICT,
  invoice_number text,
  normalized_invoice_number text,
  invoice_date date,
  amount numeric(14, 2) NOT NULL,
  currency text NOT NULL,
  image_path text,
  image_hash text,
  status text NOT NULL DEFAULT 'rejected',
  reason text NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  record jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE UNIQUE INDEX IF NOT EXISTS invoices_merchant_normalized_number_unique
  ON invoices (merchant_id, normalized_invoice_number)
  WHERE normalized_invoice_number IS NOT NULL AND normalized_invoice_number <> '';

CREATE UNIQUE INDEX IF NOT EXISTS invoices_image_hash_unique
  ON invoices (image_hash)
  WHERE image_hash IS NOT NULL AND image_hash <> '';

CREATE INDEX IF NOT EXISTS invoice_duplicate_attempts_original_idx
  ON invoice_duplicate_attempts (original_invoice_id, received_at);

CREATE INDEX IF NOT EXISTS invoice_duplicate_attempts_merchant_number_idx
  ON invoice_duplicate_attempts (merchant_id, normalized_invoice_number, received_at);
