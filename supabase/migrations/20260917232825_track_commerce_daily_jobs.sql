create table if not exists public.ml_commerce_daily_jobs (
    id uuid primary key default gen_random_uuid(),
    owner_id uuid not null,
    ml_user_id text not null,
    client_name text not null,
    metric_date date not null,
    job_id text not null,
    status text not null default 'queued'
        check (status in ('queued', 'processing', 'retry', 'completed', 'failed')),
    pending_scopes text[] not null default array['commerce', 'advertising']::text[],
    attempts integer not null default 0 check (attempts >= 0),
    last_error text,
    queued_at timestamptz not null default now(),
    started_at timestamptz,
    completed_at timestamptz,
    updated_at timestamptz not null default now(),
    unique (owner_id, metric_date),
    unique (job_id)
);

create index if not exists ml_commerce_daily_jobs_status_date_idx
    on public.ml_commerce_daily_jobs (status, metric_date desc);

alter table public.ml_commerce_daily_jobs enable row level security;
revoke all on table public.ml_commerce_daily_jobs from anon, authenticated;
grant select, insert, update, delete on table public.ml_commerce_daily_jobs to service_role;

comment on table public.ml_commerce_daily_jobs is
    'Acompanhamento interno e idempotente da coleta diária de métricas ML executada via Railway/BullMQ.';
