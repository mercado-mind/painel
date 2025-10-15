-- Update RLS policies for item_pricing to allow admin role

-- Drop existing policies
DROP POLICY IF EXISTS "Users can insert their own pricing" ON public.item_pricing;
DROP POLICY IF EXISTS "Users can update their own pricing" ON public.item_pricing;
DROP POLICY IF EXISTS "Users can view their own pricing" ON public.item_pricing;

-- Recreate policies with role-based access
CREATE POLICY "Users can insert their own pricing" 
ON public.item_pricing 
FOR INSERT 
WITH CHECK (
  auth.uid() = owner_id 
  OR public.has_role(auth.uid(), 'admin')
);

CREATE POLICY "Users can update their own pricing" 
ON public.item_pricing 
FOR UPDATE 
USING (
  auth.uid() = owner_id 
  OR public.has_role(auth.uid(), 'admin')
);

CREATE POLICY "Users can view their own pricing" 
ON public.item_pricing 
FOR SELECT 
USING (
  auth.uid() = owner_id 
  OR public.has_role(auth.uid(), 'admin')
);