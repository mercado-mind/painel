create table if not exists public.ml_metrics_billing_batches (
    id bigint generated always as identity primary key,
    job_id uuid not null references public.ml_metrics_refresh_jobs(id) on delete cascade,
    batch_index integer not null check (batch_index >= 0),
    order_ids text[] not null,
    covered_order_ids text[] not null default '{}',
    total_charges numeric(14, 2) not null default 0 check (total_charges >= 0),
    charge_types jsonb not null default '{}'::jsonb,
    completed_at timestamptz not null default now(),
    unique (job_id, batch_index)
);

alter table public.ml_metrics_billing_batches enable row level security;
revoke all on table public.ml_metrics_billing_batches from anon, authenticated;

comment on table public.ml_metrics_billing_batches is
    'Progresso durável e retomável dos lotes de Billing de Metrics; acesso exclusivo por service_role.';
