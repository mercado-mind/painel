-- Add owner_id and ml_user_id to ml_tokens table for multiuser support
ALTER TABLE public.ml_tokens 
ADD COLUMN IF NOT EXISTS owner_id UUID,
ADD COLUMN IF NOT EXISTS ml_user_id TEXT,
ADD COLUMN IF NOT EXISTS ml_user_data JSONB;

-- Update existing records to have a placeholder owner_id (will need manual update or re-auth)
UPDATE public.ml_tokens 
SET owner_id = gen_random_uuid() 
WHERE owner_id IS NULL;

-- Update existing records to copy user_id to ml_user_id
UPDATE public.ml_tokens 
SET ml_user_id = user_id 
WHERE ml_user_id IS NULL;

-- Make owner_id NOT NULL after updating existing records
ALTER TABLE public.ml_tokens 
ALTER COLUMN owner_id SET NOT NULL,
ALTER COLUMN ml_user_id SET NOT NULL;

-- Drop old user_id column as it's replaced by ml_user_id
ALTER TABLE public.ml_tokens 
DROP COLUMN IF EXISTS user_id;

-- Add unique constraint to prevent duplicate ML accounts for same owner
ALTER TABLE public.ml_tokens 
DROP CONSTRAINT IF EXISTS ml_tokens_owner_ml_user_unique;

ALTER TABLE public.ml_tokens 
ADD CONSTRAINT ml_tokens_owner_ml_user_unique UNIQUE (owner_id, ml_user_id);

-- Update RLS policies to filter by owner_id
DROP POLICY IF EXISTS "Allow public access" ON public.ml_tokens;

ALTER TABLE public.ml_tokens ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their own ML tokens"
ON public.ml_tokens
FOR SELECT
TO authenticated
USING (auth.uid() = owner_id);

CREATE POLICY "Users can insert their own ML tokens"
ON public.ml_tokens
FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "Users can update their own ML tokens"
ON public.ml_tokens
FOR UPDATE
TO authenticated
USING (auth.uid() = owner_id);

CREATE POLICY "Service role can manage all tokens"
ON public.ml_tokens
FOR ALL
TO service_role
USING (true)
WITH CHECK (true);