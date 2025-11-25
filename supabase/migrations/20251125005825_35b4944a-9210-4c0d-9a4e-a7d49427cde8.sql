-- Add unique constraint on ml_user_id to prevent duplicate ML accounts
ALTER TABLE public.ml_tokens
ADD CONSTRAINT ml_tokens_ml_user_id_key UNIQUE (ml_user_id);