ALTER TABLE public.user_roles
  ADD COLUMN IF NOT EXISTS onboarding_completed boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS onboarding_answers jsonb;

UPDATE public.user_roles
SET onboarding_completed = false
WHERE role IN ('cliente', 'cliente_saas', 'cliente_white_label')
  AND onboarding_answers IS NULL;
