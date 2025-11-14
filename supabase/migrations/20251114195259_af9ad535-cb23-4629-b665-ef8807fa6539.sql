-- Remove the restrictive funcionario policy for action_logs
DROP POLICY IF EXISTS "Funcionario can view owner logs" ON action_logs;

-- Create new policy allowing funcionarios to view all logs (same as admin)
CREATE POLICY "Funcionario can view all logs"
ON action_logs
FOR SELECT
TO authenticated
USING (has_role(auth.uid(), 'funcionario'::app_role));