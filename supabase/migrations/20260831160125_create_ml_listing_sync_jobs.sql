create table if not exists public.ml_listing_sync_jobs (
    id uuid primary key default gen_random_uuid(),
    owner_id uuid not null,
    requested_by_user_id uuid not null,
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

alter table public.ml_listing_sync_jobs enable row level security;
revoke all on table public.ml_listing_sync_jobs from anon, authenticated;
grant all on table public.ml_listing_sync_jobs to service_role;

create unique index if not exists ml_listing_sync_jobs_active_owner_idx
    on public.ml_listing_sync_jobs (owner_id)
    where status in ('queued', 'processing');

create index if not exists ml_listing_sync_jobs_owner_created_idx
    on public.ml_listing_sync_jobs (owner_id, created_at desc);

create index if not exists ml_listing_sync_jobs_status_created_idx
    on public.ml_listing_sync_jobs (status, created_at)
    where status in ('queued', 'processing');

comment on table public.ml_listing_sync_jobs is
    'Durable listing synchronization jobs. Accessible only by the backend service role.';
