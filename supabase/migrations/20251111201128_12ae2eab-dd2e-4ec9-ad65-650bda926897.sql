-- Add linked_owner_id to user_roles table to link clients to specific accounts
-- Not using foreign key since owner_id is not unique in ml_tokens
ALTER TABLE public.user_roles 
ADD COLUMN linked_owner_id uuid;

-- Create index for better performance
CREATE INDEX idx_user_roles_linked_owner ON public.user_roles(linked_owner_id);

-- Update RLS policy to restrict client access to only their linked account
CREATE POLICY "Clients can only see their linked account" 
ON public.ml_tokens 
FOR SELECT 
USING (
  EXISTS (
    SELECT 1 FROM public.user_roles 
    WHERE user_roles.user_id = auth.uid() 
    AND user_roles.role = 'cliente'::app_role 
    AND user_roles.linked_owner_id = ml_tokens.owner_id
  ) OR auth.uid() = ml_tokens.owner_id
);

COMMENT ON COLUMN public.user_roles.linked_owner_id IS 'Links a client user to a specific ML account owner_id (UUID reference without FK constraint)';
