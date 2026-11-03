-- Meta do mês (aba "Meta"): uma linha por mês. Mudar a meta de um mês não altera os outros.
-- Campos vazios = sem meta definida para aquele indicador.
create table if not exists public.goal_months (
    month date primary key check (extract(day from month) = 1),     -- primeiro dia do mês
    revenue_goal numeric(14,2) check (revenue_goal is null or revenue_goal > 0),            -- meta de faturamento
    revenue_super_goal numeric(14,2) check (revenue_super_goal is null or revenue_super_goal > 0), -- super meta
    cpl_goal numeric(10,2) check (cpl_goal is null or cpl_goal > 0),                        -- custo por lead (máximo)
    leads_goal integer check (leads_goal is null or leads_goal > 0),                        -- leads gerados
    meetings_goal integer check (meetings_goal is null or meetings_goal > 0),               -- reuniões agendadas
    no_show_goal_pct numeric(5,2) check (no_show_goal_pct is null or (no_show_goal_pct >= 0 and no_show_goal_pct <= 100)), -- no-show máximo (% das agendadas)
    ad_spend_goal numeric(12,2) check (ad_spend_goal is null or ad_spend_goal > 0),         -- investimento em tráfego (verba)
    renewal_goal_pct numeric(5,2) check (renewal_goal_pct is null or (renewal_goal_pct > 0 and renewal_goal_pct <= 100)), -- renovação do mês
    changed_by text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint goal_months_super_above check (revenue_super_goal is null or revenue_goal is null or revenue_super_goal >= revenue_goal)
);
alter table public.goal_months enable row level security;
revoke all on table public.goal_months from anon, authenticated;

-- Registro das mudanças de meta (quem, quando, antes e depois).
create table if not exists public.goal_log (
    id bigserial primary key,
    action text not null check (action in ('criou', 'editou', 'excluiu')),
    month date not null,
    before jsonb,
    after jsonb,
    changed_by text,
    created_at timestamptz not null default now()
);
alter table public.goal_log enable row level security;
revoke all on table public.goal_log from anon, authenticated;

-- Etapas do CRM que contam para a meta (crm_config): quando o negócio CAI nessa etapa, conta 1.
insert into public.crm_config (key, value) values ('goal_stages', '{"meeting": "Reunião agendada", "noShow": "No-show"}'::jsonb)
on conflict (key) do nothing;
