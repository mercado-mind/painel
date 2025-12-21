-- Fix funcionario logs visibility to see linked owner logs
DROP POLICY IF EXISTS "Funcionario can view logs" ON public.action_logs;

CREATE POLICY "Funcionario can view owner logs"
ON public.action_logs
FOR SELECT
USING (
  has_role(auth.uid(), 'funcionario'::app_role)
  AND EXISTS (
    SELECT 1
    FROM public.user_roles ur
    WHERE ur.user_id = auth.uid()
      AND ur.role = 'funcionario'::app_role
      AND ur.linked_owner_id = action_logs.owner_id
  )
);
