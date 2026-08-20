alter table public.user_roles
  add column if not exists updated_at timestamp with time zone default now(),
  add column if not exists onboarding_completed boolean not null default true,
  add column if not exists onboarding_answers jsonb;

comment on column public.user_roles.onboarding_completed is
  'Existing accounts remain true. New self-service registrations are explicitly created as false.';

comment on column public.user_roles.onboarding_answers is
  'Answers submitted by the client qualification onboarding popup.';

notify pgrst, 'reload schema';
