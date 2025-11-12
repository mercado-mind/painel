-- Create action_logs table
CREATE TABLE IF NOT EXISTS public.action_logs (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  owner_id uuid NOT NULL,
  user_id uuid NOT NULL,
  user_name text NOT NULL,
  action_type text NOT NULL,
  action_details jsonb,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.action_logs ENABLE ROW LEVEL SECURITY;

-- Admin can view all logs
CREATE POLICY "Admin can view all logs"
ON public.action_logs
FOR SELECT
TO authenticated
USING (has_role(auth.uid(), 'admin'::app_role));

-- Funcionario can view logs for their owner_id
CREATE POLICY "Funcionario can view logs"
ON public.action_logs
FOR SELECT
TO authenticated
USING (
  has_role(auth.uid(), 'funcionario'::app_role) 
  AND owner_id = auth.uid()
);

-- Admin can delete logs
CREATE POLICY "Admin can delete logs"
ON public.action_logs
FOR DELETE
TO authenticated
USING (has_role(auth.uid(), 'admin'::app_role));

-- Users can insert their own logs
CREATE POLICY "Users can insert logs"
ON public.action_logs
FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = user_id);

-- Create index for better performance
CREATE INDEX IF NOT EXISTS idx_action_logs_owner_id ON public.action_logs(owner_id);
CREATE INDEX IF NOT EXISTS idx_action_logs_created_at ON public.action_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_action_logs_action_type ON public.action_logs(action_type);

-- Add user_name column to user_roles table
ALTER TABLE public.user_roles ADD COLUMN IF NOT EXISTS user_name text;