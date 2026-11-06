-- Webhook do Asaas (Central · Contratos): acompanha cobranças excluídas e registra cada evento recebido.
alter table public.contract_receipts add column if not exists deleted_at timestamptz;  -- quando foi excluída no Asaas (null = não excluída)

create table if not exists public.asaas_webhook_events (
    id bigint generated always as identity primary key,
    event_id text unique,              -- id do evento no Asaas (o Asaas pode reenviar o mesmo evento)
    event text not null,
    payment_id text,
    received_at timestamptz not null default now(),
    ok boolean,
    error text,
    payload jsonb not null
);
create index if not exists asaas_webhook_events_received_idx on public.asaas_webhook_events (received_at desc);
create index if not exists contract_receipts_deleted_idx on public.contract_receipts (deleted_at desc) where deleted_at is not null;

alter table public.asaas_webhook_events enable row level security;
revoke all on table public.asaas_webhook_events from anon, authenticated;
