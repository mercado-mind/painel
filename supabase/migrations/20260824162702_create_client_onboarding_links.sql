create table public.client_onboarding_links (
    id uuid primary key default gen_random_uuid(),
    token_hash text not null unique,
    plan_type text not null check (plan_type in ('market_research', 'management', 'advertising')),
    status text not null default 'pending' check (status in ('pending', 'processing', 'completed', 'failed', 'expired', 'cancelled')),
    generated_by uuid references auth.users(id) on delete set null,
    expires_at timestamptz not null,
    processing_started_at timestamptz,
    completed_at timestamptz,
    failed_at timestamptz,
    attempt_count integer not null default 0 check (attempt_count >= 0),
    last_error text,
    clickup_folder_id text,
    clickup_advertising_list_id text,
    clickup_general_list_id text,
    clickup_task_id text,
    created_user_id uuid references auth.users(id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create index client_onboarding_links_status_expires_idx
    on public.client_onboarding_links (status, expires_at);

alter table public.client_onboarding_links enable row level security;

revoke all on table public.client_onboarding_links from anon, authenticated;
grant select, insert, update on table public.client_onboarding_links to service_role;

comment on table public.client_onboarding_links is
    'Server-only lifecycle and audit record for public client onboarding links. Raw tokens are never stored.';
