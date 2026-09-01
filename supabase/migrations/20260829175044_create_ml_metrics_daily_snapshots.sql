create table if not exists public.ml_metrics_daily_runs (
    run_date date primary key,
    source text not null check (source in ('scheduled_primary', 'scheduled_fallback', 'manual')),
    status text not null check (status in ('running', 'completed', 'failed')),
    started_at timestamptz not null default now(),
    heartbeat_at timestamptz not null default now(),
    completed_at timestamptz,
    error_message text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table if not exists public.ml_metrics_daily_snapshots (
    id bigint generated always as identity primary key,
    owner_id uuid not null,
    metric_date date not null,
    status text not null default 'queued'
        check (status in ('queued', 'processing', 'completed', 'failed')),
    result jsonb,
    partial boolean not null default false,
    warnings jsonb not null default '[]'::jsonb,
    attempts smallint not null default 0 check (attempts >= 0),
    started_at timestamptz,
    collected_at timestamptz,
    error_message text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint ml_metrics_daily_snapshots_owner_date_key unique (owner_id, metric_date),
    constraint ml_metrics_daily_snapshots_result_check check (
        status <> 'completed' or result is not null
    )
);

create index if not exists ml_metrics_daily_snapshots_pending_idx
    on public.ml_metrics_daily_snapshots (metric_date, created_at)
    where status in ('queued', 'processing');

alter table public.ml_metrics_daily_runs enable row level security;
alter table public.ml_metrics_daily_snapshots enable row level security;

revoke all on table public.ml_metrics_daily_runs from anon, authenticated;
revoke all on table public.ml_metrics_daily_snapshots from anon, authenticated;
grant all on table public.ml_metrics_daily_runs to service_role;
grant all on table public.ml_metrics_daily_snapshots to service_role;
grant usage, select on sequence public.ml_metrics_daily_snapshots_id_seq to service_role;
