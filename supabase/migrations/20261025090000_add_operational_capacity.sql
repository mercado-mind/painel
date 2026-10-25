-- Gestão operacional (somente admin): cadastro de KPIs da capacidade.
-- Migração só ADITIVA e idempotente: cria tabelas/índices novos, liga RLS e
-- não toca em nenhuma tabela existente. Acesso apenas pelo backend
-- (service_role); nenhuma policy para anon/authenticated.

create table if not exists public.ops_delivery_type_times (
    option_id text primary key,              -- option_id do campo "Tipo de entrega" no ClickUp
    option_name text not null,
    minutes numeric(8,2) check (minutes is null or minutes >= 0),
    role text,                               -- função que faz esse tipo
    updated_by uuid,
    updated_by_name text,
    updated_at timestamptz not null default now()
);

create table if not exists public.ops_capacity_members (
    member_id text primary key,              -- id do membro no ClickUp
    name text not null,
    email text,
    active boolean not null default true,    -- entra na conta
    role text,
    weekly_hours numeric(6,2) not null default 40 check (weekly_hours >= 0),
    delivery_pct numeric(5,2) not null default 75 check (delivery_pct >= 0 and delivery_pct <= 100),
    updated_by uuid,
    updated_by_name text,
    updated_at timestamptz not null default now()
);

create table if not exists public.ops_fixed_activities (
    id uuid primary key default gen_random_uuid(),
    name text not null,
    role text not null,
    scope text not null check (scope in ('ads_clients', 'all_active')),
    minutes_per_client_week numeric(8,2) not null default 0 check (minutes_per_client_week >= 0),
    updated_by uuid,
    updated_by_name text,
    updated_at timestamptz not null default now()
);

create table if not exists public.ops_capacity_settings (
    key text primary key,                    -- ex.: "roles" (lista de funções)
    value jsonb not null,
    updated_by uuid,
    updated_by_name text,
    updated_at timestamptz not null default now()
);

create table if not exists public.ops_capacity_history (
    id bigint generated always as identity primary key,
    entity text not null,                    -- delivery_type | member | fixed_activity | setting
    entity_id text not null,
    entity_label text,
    before_value jsonb,
    after_value jsonb,
    changed_by uuid,
    changed_by_name text,
    changed_at timestamptz not null default now()
);

create index if not exists ops_capacity_history_changed_at_idx
    on public.ops_capacity_history (changed_at desc);

alter table public.ops_delivery_type_times enable row level security;
alter table public.ops_capacity_members enable row level security;
alter table public.ops_fixed_activities enable row level security;
alter table public.ops_capacity_settings enable row level security;
alter table public.ops_capacity_history enable row level security;

revoke all on table public.ops_delivery_type_times from anon, authenticated;
revoke all on table public.ops_capacity_members from anon, authenticated;
revoke all on table public.ops_fixed_activities from anon, authenticated;
revoke all on table public.ops_capacity_settings from anon, authenticated;
revoke all on table public.ops_capacity_history from anon, authenticated;

comment on table public.ops_delivery_type_times is 'Backend-only (admin): tempo médio e função por Tipo de entrega do ClickUp.';
comment on table public.ops_capacity_members is 'Backend-only (admin): horas e função de cada colaborador na conta de capacidade.';
comment on table public.ops_fixed_activities is 'Backend-only (admin): trabalho fixo por cliente que não vira tarefa.';
comment on table public.ops_capacity_settings is 'Backend-only (admin): configurações da capacidade (ex.: lista de funções).';
comment on table public.ops_capacity_history is 'Backend-only (admin): histórico de alterações do cadastro de KPIs.';
