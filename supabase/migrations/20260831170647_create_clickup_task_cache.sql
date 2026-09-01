create table if not exists public.clickup_tasks (
    task_id text primary key,
    list_id text not null,
    list_name text,
    parent_id text,
    name text not null,
    status text,
    status_type text,
    status_color text,
    date_created bigint,
    date_done bigint,
    due_date bigint,
    is_market_research boolean not null default false,
    task_data jsonb not null,
    clickup_updated_at bigint,
    synced_at timestamptz not null default now(),
    deleted_at timestamptz
);

create index if not exists clickup_tasks_list_created_idx
    on public.clickup_tasks (list_id, date_created desc)
    where deleted_at is null;
create index if not exists clickup_tasks_list_status_idx
    on public.clickup_tasks (list_id, status)
    where deleted_at is null;
create index if not exists clickup_tasks_date_done_idx
    on public.clickup_tasks (date_done desc)
    where deleted_at is null and date_done is not null;

create table if not exists public.clickup_task_sync_state (
    list_id text primary key,
    initial_sync_completed_at timestamptz not null,
    last_reconciled_at timestamptz not null,
    task_count integer not null default 0 check (task_count >= 0),
    last_error text,
    updated_at timestamptz not null default now()
);

alter table public.clickup_tasks enable row level security;
alter table public.clickup_task_sync_state enable row level security;

revoke all on table public.clickup_tasks from anon, authenticated;
revoke all on table public.clickup_task_sync_state from anon, authenticated;
grant all on table public.clickup_tasks to service_role;
grant all on table public.clickup_task_sync_state to service_role;

comment on table public.clickup_tasks is
    'Backend-only read model of ClickUp tasks. ClickUp remains the write source.';
comment on table public.clickup_task_sync_state is
    'Tracks complete initial population and reconciliation per ClickUp list.';
