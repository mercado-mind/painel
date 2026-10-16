-- Auditoria noturna de promoções solicitada pelo CÉREBRO (somente leitura no ML).
create table if not exists public.cerebro_promotion_audit_jobs (
    id uuid primary key default gen_random_uuid(),
    owner_id uuid not null,
    ml_user_id text,
    client_name text,
    mode text not null check (mode in ('candidates', 'all')),
    status text not null default 'queued'
        check (status in ('queued', 'running', 'paused', 'done', 'failed', 'skipped')),
    status_reason text,
    item_ids text[] not null default array[]::text[],
    cursor integer not null default 0 check (cursor >= 0),
    total integer not null default 0,
    ml_calls integer not null default 0,
    rate_limited integer not null default 0,
    errors integer not null default 0,
    pauses integer not null default 0,
    gateway_wait_ms_total bigint not null default 0,
    summary jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now(),
    started_at timestamptz,
    finished_at timestamptz,
    updated_at timestamptz not null default now()
);

create table if not exists public.cerebro_promotion_audit_items (
    job_id uuid not null references public.cerebro_promotion_audit_jobs (id) on delete cascade,
    owner_id uuid not null,
    item_id text not null,
    db_signal_no_promo boolean not null,
    ml_status text not null
        check (ml_status in ('sem_promocao', 'participando', 'candidato', 'pendente', 'erro')),
    promotions jsonb not null default '[]'::jsonb,
    error text,
    checked_at timestamptz not null default now(),
    primary key (job_id, item_id)
);

create index if not exists cerebro_promotion_audit_jobs_status_idx
    on public.cerebro_promotion_audit_jobs (status, created_at desc);
create index if not exists cerebro_promotion_audit_items_checked_idx
    on public.cerebro_promotion_audit_items (checked_at);

alter table public.cerebro_promotion_audit_jobs enable row level security;
alter table public.cerebro_promotion_audit_items enable row level security;
revoke all on table public.cerebro_promotion_audit_jobs from anon, authenticated;
revoke all on table public.cerebro_promotion_audit_items from anon, authenticated;
grant select, insert, update, delete on table public.cerebro_promotion_audit_jobs to service_role;
grant select, insert, update, delete on table public.cerebro_promotion_audit_items to service_role;

comment on table public.cerebro_promotion_audit_jobs is
    'Jobs da auditoria noturna de promoções pedida pelo CÉREBRO. Somente leitura no Mercado Livre; retenção de 30 dias.';
