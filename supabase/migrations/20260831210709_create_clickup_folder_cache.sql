create table if not exists public.clickup_folders (
    folder_id text primary key,
    name text not null,
    folder_data jsonb not null,
    synced_at timestamptz not null default now()
);

create index if not exists clickup_folders_synced_at_idx
    on public.clickup_folders (synced_at desc);

alter table public.clickup_folders enable row level security;
revoke all on table public.clickup_folders from anon, authenticated;
grant all on table public.clickup_folders to service_role;

comment on table public.clickup_folders is
    'Backend-only read model of ClickUp folders and their lists.';
