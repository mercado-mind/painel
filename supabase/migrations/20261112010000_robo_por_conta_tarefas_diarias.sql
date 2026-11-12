-- Cliente de Publicidade: escolhe o que o robô consulta na conta dele e marca as tarefas diárias como feitas.
-- Cada consulta escolhida pelo cliente vale para a conta dele, independente da configuração geral
-- (robot_check_settings). Só o botão geral "Robô ativo" e o robô da conta (ml_tokens.is_robot_active) param tudo.

create table if not exists public.robot_account_settings (
  owner_id text not null,
  key text not null,
  enabled boolean not null,
  updated_by text,
  updated_at timestamptz not null default now(),
  primary key (owner_id, key)
);

alter table public.robot_account_settings enable row level security;
revoke all on public.robot_account_settings from public, anon, authenticated;
grant select, insert, update, delete on public.robot_account_settings to service_role;
drop policy if exists robot_account_settings_backend_only on public.robot_account_settings;
create policy robot_account_settings_backend_only on public.robot_account_settings for all to service_role using (true) with check (true);

-- Tarefa diária feita (por item, check e dia). O robô grava os achados sem estas colunas, então não as apaga.
alter table public.robot_check_findings add column if not exists done_at timestamptz;
alter table public.robot_check_findings add column if not exists done_by text;
create index if not exists robot_check_findings_owner_day_idx on public.robot_check_findings(owner_id, run_day desc);
