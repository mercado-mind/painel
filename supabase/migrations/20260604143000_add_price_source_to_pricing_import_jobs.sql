ALTER TABLE pricing_import_jobs
ADD COLUMN IF NOT EXISTS price_source TEXT NOT NULL DEFAULT 'SHEET';

ALTER TABLE pricing_import_jobs
DROP CONSTRAINT IF EXISTS pricing_import_jobs_price_source_check;

ALTER TABLE pricing_import_jobs
ADD CONSTRAINT pricing_import_jobs_price_source_check
CHECK (price_source IN ('SHEET', 'ML'));
