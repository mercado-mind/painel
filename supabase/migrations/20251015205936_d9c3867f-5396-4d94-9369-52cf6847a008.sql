-- Add calculated pricing fields to item_pricing table
ALTER TABLE public.item_pricing 
ADD COLUMN IF NOT EXISTS ml_fee NUMERIC,
ADD COLUMN IF NOT EXISTS tax_amount NUMERIC,
ADD COLUMN IF NOT EXISTS profit NUMERIC,
ADD COLUMN IF NOT EXISTS profit_margin NUMERIC;