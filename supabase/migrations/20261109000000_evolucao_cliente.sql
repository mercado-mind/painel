-- Evolução do cliente: o "antes" (30 dias anteriores ao início do contrato), guardado uma vez.
-- Depois de "complete" ou "partial" ele não é recalculado; só é refeito se a data de início do contrato mudar.
create table if not exists public.client_evolution_baselines (
    owner_id uuid primary key,
    ml_user_id text,
    contract_id bigint,
    entry_date date not null,
    window_from date not null,
    window_to date not null,
    status text not null default 'pending' check (status in ('pending', 'complete', 'partial', 'unavailable')),
    days_with_data integer not null default 0,
    ads_days integer not null default 0,
    revenue numeric(16, 2),
    visits bigint,
    orders integer,
    ads_investment numeric(16, 2),
    ads_revenue numeric(16, 2),
    roas numeric(16, 4),
    tacos numeric(16, 4),
    attempts integer not null default 0,
    last_attempt_at timestamptz,
    last_error text,
    frozen_at timestamptz,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

alter table public.client_evolution_baselines add column if not exists contract_id bigint;

create index if not exists client_evolution_baselines_status_idx on public.client_evolution_baselines (status);

alter table public.client_evolution_baselines enable row level security;
revoke all on table public.client_evolution_baselines from anon, authenticated;
grant all on table public.client_evolution_baselines to service_role;

comment on table public.client_evolution_baselines is
    'Evolução do cliente: totais dos 30 dias antes do início do contrato (fila client-evolution-baseline).';
