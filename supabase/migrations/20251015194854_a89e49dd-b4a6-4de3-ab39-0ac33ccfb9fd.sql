-- Create item_pricing table
CREATE TABLE public.item_pricing (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  item_id TEXT NOT NULL,
  owner_id UUID NOT NULL,
  cost_price NUMERIC(10,2),
  final_price NUMERIC(10,2),
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  UNIQUE(item_id, owner_id)
);

-- Enable RLS
ALTER TABLE public.item_pricing ENABLE ROW LEVEL SECURITY;

-- RLS Policies
CREATE POLICY "Users can view their own pricing"
ON public.item_pricing
FOR SELECT
USING (auth.uid() = owner_id);

CREATE POLICY "Users can insert their own pricing"
ON public.item_pricing
FOR INSERT
WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "Users can update their own pricing"
ON public.item_pricing
FOR UPDATE
USING (auth.uid() = owner_id);

-- Trigger for updated_at
CREATE TRIGGER update_item_pricing_updated_at
BEFORE UPDATE ON public.item_pricing
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();