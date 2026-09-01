create table if not exists public.ml_metrics_refresh_jobs (
    id uuid primary key default gen_random_uuid(),
    request_key text not null,
    requested_by_user_id uuid not null,
    owner_id uuid not null,
    date_from date not null,
    date_to date not null,
    status text not null default 'queued'
        check (status in ('queued', 'processing', 'completed', 'failed')),
    result jsonb,
    error_message text,
    attempts integer not null default 0 check (attempts >= 0),
    started_at timestamptz,
    completed_at timestamptz,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

alter table public.ml_metrics_refresh_jobs enable row level security;
revoke all on table public.ml_metrics_refresh_jobs from anon, authenticated;

create unique index if not exists ml_metrics_refresh_jobs_active_request_key_idx
    on public.ml_metrics_refresh_jobs (request_key)
    where status in ('queued', 'processing');

create index if not exists ml_metrics_refresh_jobs_user_created_idx
    on public.ml_metrics_refresh_jobs (requested_by_user_id, created_at desc);

create index if not exists ml_metrics_refresh_jobs_owner_period_idx
    on public.ml_metrics_refresh_jobs (owner_id, date_from, date_to, created_at desc);

comment on table public.ml_metrics_refresh_jobs is
    'Jobs duráveis de atualização de Metrics, acessíveis somente pela API com service_role.';
