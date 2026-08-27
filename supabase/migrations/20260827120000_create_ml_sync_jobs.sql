create table if not exists public.ml_sync_jobs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  requested_by uuid not null,
  bull_job_id text,
  status text not null default 'queued' check (status in ('queued','running','completed','partial','failed')),
  stage text not null default 'queue',
  progress integer not null default 0 check (progress between 0 and 100),
  total_items integer not null default 0 check (total_items >= 0),
  processed_items integer not null default 0 check (processed_items >= 0),
  failed_items integer not null default 0 check (failed_items >= 0),
  stages jsonb not null default '[]'::jsonb,
  errors jsonb not null default '[]'::jsonb,
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists ml_sync_jobs_owner_created_idx on public.ml_sync_jobs (owner_id, created_at desc);
create index if not exists ml_sync_jobs_status_idx on public.ml_sync_jobs (status);

alter table public.ml_sync_jobs enable row level security;
revoke all on table public.ml_sync_jobs from public, anon, authenticated;
grant all on table public.ml_sync_jobs to service_role;

comment on table public.ml_sync_jobs is
  'Progresso interno das sincronizacoes do Mercado Livre, acessivel somente pela API com service_role.';
