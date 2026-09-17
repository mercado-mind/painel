-- Additive foundation for the scalable Mercado Livre audit.
-- This migration does not start new workers or change the current scheduler.

alter table public.ml_robot_daily_runs
    add column if not exists run_id uuid not null default gen_random_uuid(),
    add column if not exists run_type text not null default 'legacy_daily',
    add column if not exists scheduled_for timestamptz,
    add column if not exists items_total integer not null default 0,
    add column if not exists items_processed integer not null default 0,
    add column if not exists items_failed integer not null default 0,
    add column if not exists metadata jsonb not null default '{}'::jsonb;

create unique index if not exists ml_robot_daily_runs_run_id_idx
    on public.ml_robot_daily_runs (run_id);

create index if not exists ml_robot_daily_runs_type_status_idx
    on public.ml_robot_daily_runs (run_type, status, started_at desc);

alter table public.ml_listings
    add column if not exists health_last_checked_at timestamptz,
    add column if not exists health_check_status text,
    add column if not exists health_check_version text,
    add column if not exists health_check_error text,
    add column if not exists health_check_attempts integer not null default 0,
    add column if not exists next_health_check_at timestamptz,
    add column if not exists last_audit_run_id uuid;

alter table public.ml_listings
    drop constraint if exists ml_listings_health_check_status_check;

alter table public.ml_listings
    add constraint ml_listings_health_check_status_check
    check (
        health_check_status is null
        or health_check_status in ('queued', 'processing', 'completed', 'failed', 'skipped')
    );

alter table public.ml_listings
    drop constraint if exists ml_listings_health_check_attempts_check;

alter table public.ml_listings
    add constraint ml_listings_health_check_attempts_check
    check (health_check_attempts >= 0);

alter table public.ml_listings
    drop constraint if exists ml_listings_last_audit_run_id_fkey;

alter table public.ml_listings
    add constraint ml_listings_last_audit_run_id_fkey
    foreign key (last_audit_run_id)
    references public.ml_robot_daily_runs (run_id)
    on delete set null;

create index if not exists ml_listings_audit_due_idx
    on public.ml_listings (owner_id, health_last_checked_at asc nulls first, item_id)
    where status = 'active';

create index if not exists ml_listings_audit_retry_idx
    on public.ml_listings (next_health_check_at, owner_id)
    where health_check_status = 'failed';

create table if not exists public.clickup_command_outbox (
    id uuid primary key default gen_random_uuid(),
    idempotency_key text not null unique,
    owner_id uuid not null,
    item_id text,
    command_type text not null,
    payload jsonb not null default '{}'::jsonb,
    status text not null default 'pending'
        check (status in ('pending', 'processing', 'delivered', 'retry', 'dead')),
    attempts integer not null default 0 check (attempts >= 0),
    next_attempt_at timestamptz not null default now(),
    last_error text,
    delivered_at timestamptz,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

comment on table public.clickup_command_outbox is
    'Backend-only durable outbox for idempotent ClickUp commands emitted by Mercado Livre audits.';

alter table public.clickup_command_outbox enable row level security;
revoke all on table public.clickup_command_outbox from anon, authenticated;
grant select, insert, update, delete on table public.clickup_command_outbox to service_role;

create index if not exists clickup_command_outbox_delivery_idx
    on public.clickup_command_outbox (status, next_attempt_at, created_at)
    where status in ('pending', 'retry');

create index if not exists clickup_command_outbox_owner_idx
    on public.clickup_command_outbox (owner_id, created_at desc);
