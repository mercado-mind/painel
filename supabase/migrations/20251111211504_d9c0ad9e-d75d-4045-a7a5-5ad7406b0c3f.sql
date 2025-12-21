-- Create function to check if user is a cliente linked to an owner
CREATE OR REPLACE FUNCTION public.is_linked_cliente(_user_id uuid, _owner_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles
    WHERE user_id = _user_id
      AND role = 'cliente'
      AND linked_owner_id = _owner_id
  )
$$;

-- Update item_pricing RLS policies to allow clientes to access pricing for their linked accounts
DROP POLICY IF EXISTS "Users can view their own pricing" ON public.item_pricing;
DROP POLICY IF EXISTS "Users can insert their own pricing" ON public.item_pricing;
DROP POLICY IF EXISTS "Users can update their own pricing" ON public.item_pricing;

CREATE POLICY "Users can view pricing"
ON public.item_pricing
FOR SELECT
USING (
  auth.uid() = owner_id 
  OR has_role(auth.uid(), 'admin'::app_role) 
  OR has_role(auth.uid(), 'funcionario'::app_role)
  OR is_linked_cliente(auth.uid(), owner_id)
);

CREATE POLICY "Users can insert pricing"
ON public.item_pricing
FOR INSERT
WITH CHECK (
  auth.uid() = owner_id 
  OR has_role(auth.uid(), 'admin'::app_role) 
  OR has_role(auth.uid(), 'funcionario'::app_role)
  OR is_linked_cliente(auth.uid(), owner_id)
);

CREATE POLICY "Users can update pricing"
ON public.item_pricing
FOR UPDATE
USING (
  auth.uid() = owner_id 
  OR has_role(auth.uid(), 'admin'::app_role) 
  OR has_role(auth.uid(), 'funcionario'::app_role)
  OR is_linked_cliente(auth.uid(), owner_id)
);