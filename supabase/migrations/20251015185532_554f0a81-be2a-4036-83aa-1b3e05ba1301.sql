-- Add client management fields to ml_tokens table
ALTER TABLE public.ml_tokens 
ADD COLUMN IF NOT EXISTS client_name TEXT,
ADD COLUMN IF NOT EXISTS tax_rate NUMERIC(5,2) DEFAULT 0 CHECK (tax_rate >= 0 AND tax_rate <= 100);

COMMENT ON COLUMN public.ml_tokens.client_name IS 'Custom name for the client/account';
COMMENT ON COLUMN public.ml_tokens.tax_rate IS 'Tax rate percentage (0-100) for pricing calculations';