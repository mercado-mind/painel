-- Add policy to allow service role to insert into user_roles
-- Service role operations bypass RLS, but we need to ensure this is explicit
CREATE POLICY "Service role can manage all roles"
ON public.user_roles
FOR ALL
TO service_role
USING (true)
WITH CHECK (true);