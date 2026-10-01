-- Apply once in the target project's SQL editor before publishing the endpoint.
begin;

create table if not exists public.ml_notification_inbox (
    dedup_key text primary key,
    notification_id text,
    application_id text not null,
    seller_id text not null,
    topic text not null,
    resource text not null,
    payload jsonb not null,
    status text not null default 'pending'
        check (status in ('pending', 'processing', 'processed', 'failed', 'ignored')),
    received_at timestamptz not null default now(),
    processed_at timestamptz,
    last_error text
);

create index if not exists ml_notification_inbox_pending_idx
    on public.ml_notification_inbox (received_at) where status = 'pending';
create index if not exists ml_notification_inbox_seller_received_idx
    on public.ml_notification_inbox (seller_id, received_at desc);

alter table public.ml_notification_inbox enable row level security;
revoke all on table public.ml_notification_inbox from public, anon, authenticated;
grant select, insert, update, delete on table public.ml_notification_inbox to service_role;

comment on table public.ml_notification_inbox is
    'Backend-only unverified Mercado Livre notifications. Receipt does not imply resource ownership or processing.';

commit;
