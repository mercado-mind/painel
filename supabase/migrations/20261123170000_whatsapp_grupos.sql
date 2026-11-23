-- WhatsApp em grupos (Evolution API no projeto Railway "whatsapp-grupos", número dedicado, nunca o comercial).
-- Quem quer mandar grava uma linha em whatsapp_outbox; o worker do painel envia e marca o resultado.
-- Só o backend (service_role) lê e escreve.

create table if not exists public.whatsapp_groups (
  jid text primary key,                         -- ex.: 120363...@g.us
  name text,
  size integer,
  instance text not null,
  synced_at timestamptz not null default now()
);

create table if not exists public.whatsapp_outbox (
  id bigint generated always as identity primary key,
  jid text not null check (jid ~ '^[0-9-]+@g\.us$'),  -- só grupos
  text text not null check (char_length(text) between 1 and 4000),
  status text not null default 'pendente' check (status in ('pendente', 'enviando', 'enviado', 'erro', 'cancelado')),
  requested_by text not null,                   -- quem pediu (ex.: "claude (aprovado pelo Pedro)")
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  message_id text,
  error text
);
create index if not exists whatsapp_outbox_pendente_idx on public.whatsapp_outbox (created_at) where status = 'pendente';

-- Estado da conexão do número (uma linha por instância).
create table if not exists public.whatsapp_status (
  instance text primary key,
  state text,                                   -- open | connecting | close
  checked_at timestamptz not null default now(),
  detail text
);

do $$
declare t text;
begin
  foreach t in array array['whatsapp_groups', 'whatsapp_outbox', 'whatsapp_status'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
    execute format('drop policy if exists %I on public.%I', t || '_backend_only', t);
    execute format('create policy %I on public.%I for all to service_role using (true) with check (true)', t || '_backend_only', t);
  end loop;
end $$;
