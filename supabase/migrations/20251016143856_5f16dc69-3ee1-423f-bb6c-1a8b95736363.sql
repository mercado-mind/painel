-- Add shipping_cost column to item_pricing table
ALTER TABLE public.item_pricing 
ADD COLUMN IF NOT EXISTS shipping_cost NUMERIC DEFAULT 0;