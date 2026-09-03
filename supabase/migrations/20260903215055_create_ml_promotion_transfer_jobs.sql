create table if not exists public.ml_promotion_transfer_jobs (
    id uuid primary key default gen_random_uuid(),
    requested_by_user_id uuid not null references auth.users(id) on delete cascade,
    owner_id uuid not null references auth.users(id) on delete cascade,
    phase text not null check (phase in ('analysis', 'transfer')),
    status text not null default 'queued' check (status in ('queued', 'processing', 'completed', 'failed')),
    request_key text not null,
    source_id text not null,
    source_name text,
    source_type text not null,
    target_id text not null,
    target_name text,
    target_type text not null,
    analysis_job_id uuid references public.ml_promotion_transfer_jobs(id) on delete set null,
    requested_prices jsonb not null default '{}'::jsonb,
    progress integer not null default 0 check (progress between 0 and 100),
    total_items integer not null default 0,
    processed_items integer not null default 0,
    result jsonb,
    error_message text,
    attempts integer not null default 0,
    created_at timestamptz not null default now(),
    started_at timestamptz,
    completed_at timestamptz,
    updated_at timestamptz not null default now()
);

alter table public.ml_promotion_transfer_jobs enable row level security;
revoke all on table public.ml_promotion_transfer_jobs from anon, authenticated;
grant all on table public.ml_promotion_transfer_jobs to service_role;

create unique index if not exists ml_promotion_transfer_jobs_active_request_idx
    on public.ml_promotion_transfer_jobs (request_key)
    where status in ('queued', 'processing');

create unique index if not exists ml_promotion_transfer_jobs_active_owner_idx
    on public.ml_promotion_transfer_jobs (owner_id)
    where status in ('queued', 'processing');

create index if not exists ml_promotion_transfer_jobs_owner_created_idx
    on public.ml_promotion_transfer_jobs (owner_id, created_at desc);

create index if not exists ml_promotion_transfer_jobs_requested_by_idx
    on public.ml_promotion_transfer_jobs (requested_by_user_id);

create index if not exists ml_promotion_transfer_jobs_analysis_job_idx
    on public.ml_promotion_transfer_jobs (analysis_job_id)
    where analysis_job_id is not null;

create index if not exists ml_promotion_transfer_jobs_status_created_idx
    on public.ml_promotion_transfer_jobs (status, created_at);

comment on table public.ml_promotion_transfer_jobs is
    'Internal state for queued Mercado Livre promotion eligibility analysis and transfers.';
