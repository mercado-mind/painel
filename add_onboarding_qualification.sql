ALTER TABLE public.user_roles
  ADD COLUMN IF NOT EXISTS onboarding_completed boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS onboarding_answers jsonb;

-- Apenas contas criadas pelo fluxo de cadastro devem responder ao onboarding.
-- O cadastro grava onboarding_required=true no metadata e também salva
-- onboarding_completed=false explicitamente em user_roles.
UPDATE public.user_roles ur
SET onboarding_completed = CASE
  WHEN COALESCE((au.raw_user_meta_data ->> 'onboarding_required')::boolean, false) THEN false
  ELSE true
END
FROM auth.users au
WHERE au.id = ur.user_id
  AND ur.role IN ('cliente', 'cliente_saas', 'cliente_white_label')
  AND ur.onboarding_answers IS NULL;
