-- Fase 2 do relatório semanal (aprovado pelo Kaue em 25/10/2026).
-- Migração só ADITIVA e idempotente: cria duas tabelas novas, liga RLS e não
-- toca em nenhuma tabela existente. Acesso apenas pelo backend (service_role).

create table if not exists public.ml_item_abc_weekly (
    owner_id uuid not null,
    period_start date not null,              -- 1º dia da janela de 7 dias (America/Sao_Paulo)
    period_end date not null,                -- último dia da janela (a véspera da coleta)
    item_id text not null,
    title text,
    revenue numeric(14,2) not null default 0,
    orders integer not null default 0,
    units numeric(12,2) not null default 0,
    revenue_share numeric(8,4) not null default 0,
    cumulative_share numeric(8,4) not null default 0,
    ranking integer not null,
    curve char(1) not null check (curve in ('A', 'B', 'C')),
    source_version text not null default 'abc_report_v1',
    collected_at timestamptz not null default now(),
    primary key (owner_id, period_end, item_id)
);

create index if not exists ml_item_abc_weekly_owner_week_idx
    on public.ml_item_abc_weekly (owner_id, period_end desc, curve);

create table if not exists public.ml_item_promotion_weekly (
    owner_id uuid not null,
    snapshot_date date not null,             -- dia da foto (America/Sao_Paulo)
    item_id text not null,
    promotion_id text not null,
    promotion_type text,
    promotion_name text,
    item_status text,
    price numeric(14,2),
    original_price numeric(14,2),
    start_date timestamptz,
    finish_date timestamptz,
    collected_at timestamptz not null default now(),
    primary key (owner_id, snapshot_date, item_id, promotion_id)
);

create index if not exists ml_item_promotion_weekly_owner_date_idx
    on public.ml_item_promotion_weekly (owner_id, snapshot_date desc);

alter table public.ml_item_abc_weekly enable row level security;
alter table public.ml_item_promotion_weekly enable row level security;
