alter table public.user_roles
  add column if not exists updated_at timestamp with time zone default now();

update public.user_roles
set onboarding_completed = false,
    onboarding_answers = null,
    updated_at = now()
where user_id = '45c9866e-f1c6-42b3-ada6-f10287eea5b2'
  and onboarding_answers is null;

notify pgrst, 'reload schema';;
