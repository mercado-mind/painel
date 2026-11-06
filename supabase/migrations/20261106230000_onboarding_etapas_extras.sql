-- Etapas extras do onboarding (processos da Base de Conhecimento): quando o cliente marcou cada uma como feita.
alter table public.client_onboarding_links
    add column if not exists extra_steps_done jsonb not null default '{}'::jsonb;
