CREATE TABLE IF NOT EXISTS pricing_import_jobs (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  owner_id UUID NOT NULL,
  user_id UUID,
  id_type TEXT NOT NULL CHECK (id_type IN ('SKU', 'ITEM_ID')),
  price_source TEXT NOT NULL DEFAULT 'SHEET' CHECK (price_source IN ('SHEET', 'ML')),
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'processing', 'completed', 'completed_with_errors', 'failed')),
  total_rows INTEGER NOT NULL DEFAULT 0,
  valid_rows INTEGER NOT NULL DEFAULT 0,
  total_batches INTEGER NOT NULL DEFAULT 0,
  completed_batches INTEGER NOT NULL DEFAULT 0,
  processed_rows INTEGER NOT NULL DEFAULT 0,
  successful_identifiers INTEGER NOT NULL DEFAULT 0,
  not_found_count INTEGER NOT NULL DEFAULT 0,
  error_count INTEGER NOT NULL DEFAULT 0,
  filled_items_count INTEGER NOT NULL DEFAULT 0,
  results JSONB NOT NULL DEFAULT '[]'::jsonb,
  summary JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  completed_at TIMESTAMP WITH TIME ZONE
);

CREATE INDEX IF NOT EXISTS idx_pricing_import_jobs_owner_id ON pricing_import_jobs(owner_id);
CREATE INDEX IF NOT EXISTS idx_pricing_import_jobs_status ON pricing_import_jobs(status);
CREATE INDEX IF NOT EXISTS idx_pricing_import_jobs_created_at ON pricing_import_jobs(created_at DESC);

ALTER TABLE pricing_import_jobs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow service role full access to pricing import jobs"
ON pricing_import_jobs
FOR ALL
USING (true)
WITH CHECK (true);
