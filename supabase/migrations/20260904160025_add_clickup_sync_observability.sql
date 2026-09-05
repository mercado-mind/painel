create table if not exists public.clickup_webhook_events (
    id bigint generated always as identity primary key,
    event_type text not null,
    task_id text,
    webhook_id text,
    list_id text,
    status text not null check (status in ('received', 'processed', 'failed')),
    attempts integer not null default 1 check (attempts > 0),
    error_message text,
    received_at timestamptz not null default now(),
    processed_at timestamptz,
    duration_ms integer,
    metadata jsonb not null default '{}'::jsonb
);

create index if not exists clickup_webhook_events_task_received_idx
    on public.clickup_webhook_events (task_id, received_at desc);
create index if not exists clickup_webhook_events_failed_idx
    on public.clickup_webhook_events (received_at desc)
    where status = 'failed';

create table if not exists public.clickup_reconciliation_runs (
    id uuid primary key default gen_random_uuid(),
    mode text not null check (mode in ('dry_run', 'apply')),
    status text not null check (status in ('running', 'completed', 'completed_with_errors', 'failed')),
    lists_total integer not null default 0,
    lists_completed integer not null default 0,
    clickup_tasks integer not null default 0,
    database_tasks integer not null default 0,
    missing_in_database integer not null default 0,
    divergent_tasks integer not null default 0,
    missing_in_clickup integer not null default 0,
    inserted_tasks integer not null default 0,
    updated_tasks integer not null default 0,
    report jsonb not null default '[]'::jsonb,
    error_message text,
    started_at timestamptz not null default now(),
    completed_at timestamptz,
    updated_at timestamptz not null default now()
);

create index if not exists clickup_reconciliation_runs_started_idx
    on public.clickup_reconciliation_runs (started_at desc);

alter table public.clickup_webhook_events enable row level security;
alter table public.clickup_reconciliation_runs enable row level security;
revoke all on table public.clickup_webhook_events from anon, authenticated;
revoke all on table public.clickup_reconciliation_runs from anon, authenticated;
grant all on table public.clickup_webhook_events to service_role;
grant all on table public.clickup_reconciliation_runs to service_role;
grant usage, select on sequence public.clickup_webhook_events_id_seq to service_role;

comment on table public.clickup_webhook_events is
    'Backend-only processing history for ClickUp webhook deliveries; payload content is intentionally not persisted.';
comment on table public.clickup_reconciliation_runs is
    'Auditable dry-run/apply comparisons between ClickUp and the DB-first task read model.';
