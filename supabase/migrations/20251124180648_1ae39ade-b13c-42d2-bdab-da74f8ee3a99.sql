-- Allow admins and funcionarios to view all ml_tokens
CREATE POLICY "Admins and funcionarios can view all tokens"
ON public.ml_tokens
FOR SELECT
USING (
  has_role(auth.uid(), 'admin'::app_role) 
  OR has_role(auth.uid(), 'funcionario'::app_role)
);