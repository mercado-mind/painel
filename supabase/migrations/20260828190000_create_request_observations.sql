create table if not exists public.request_observations (
    id uuid primary key default gen_random_uuid(),
    source_event_id uuid not null unique,
    occurred_at timestamptz not null,
    observed_at timestamptz not null default now(),

    level text not null,
    message text not null,
    event_type text not null check (event_type in ('api_request', 'backend_request')),
    direction text not null check (direction in ('inbound', 'outbound')),
    provider text not null,
    area text,
    method text,
    endpoint text,
    source_route text,

    request_id text,
    operation_id uuid,
    operation_type text,
    execution_class text,
    priority text,

    owner_id text,
    user_id text,
    status_code integer check (status_code is null or status_code between 100 and 599),
    success boolean,
    duration_ms integer check (duration_ms is null or duration_ms >= 0),
    estimated_requests integer check (estimated_requests is null or estimated_requests >= 0),
    actual_requests integer check (actual_requests is null or actual_requests >= 0),
    estimated_duration_ms integer check (estimated_duration_ms is null or estimated_duration_ms >= 0),
    attempt integer check (attempt is null or attempt >= 1),

    error_code text,
    error_message text,
    url text,
    raw_context jsonb not null default '{}'::jsonb
);

comment on table public.request_observations is
    'Histórico normalizado e append-only de requests observadas pelo backend.';
comment on column public.request_observations.source_event_id is
    'ID do evento original; torna a ingestão idempotente ao reprocessar respostas da API.';
comment on column public.request_observations.raw_context is
    'Contexto sanitizado do evento, preservado para evolução do schema.';

create index if not exists request_observations_occurred_at_idx
    on public.request_observations (occurred_at desc);
create index if not exists request_observations_request_id_idx
    on public.request_observations (request_id, occurred_at desc)
    where request_id is not null;
create index if not exists request_observations_operation_id_idx
    on public.request_observations (operation_id, occurred_at desc)
    where operation_id is not null;
create index if not exists request_observations_operation_type_idx
    on public.request_observations (operation_type, occurred_at desc)
    where operation_type is not null;
create index if not exists request_observations_ml_endpoint_idx
    on public.request_observations (endpoint, occurred_at desc)
    where provider = 'mercadolivre';
create index if not exists request_observations_status_code_idx
    on public.request_observations (status_code, occurred_at desc)
    where status_code is not null;
create index if not exists request_observations_owner_id_idx
    on public.request_observations (owner_id, occurred_at desc)
    where owner_id is not null;

alter table public.request_observations enable row level security;

revoke all on table public.request_observations from anon, authenticated;
revoke update, delete, truncate on table public.request_observations from service_role;
grant select, insert on table public.request_observations to service_role;
