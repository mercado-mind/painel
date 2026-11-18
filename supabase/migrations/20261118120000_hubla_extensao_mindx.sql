-- Hubla: quem compra a extensão MindX (produto "Extensão - Pesquisa de mercado" ou o combo que a inclui)
-- recebe acesso SÓ à extensão. Não cria login no painel nem mexe em user_roles.
-- Reembolso, estorno ou contestação desativam o acesso (não apagam nada).

create table if not exists public.mindx_extension_access (
  email text primary key,                -- sempre minúsculo
  active boolean not null default true,
  source text not null default 'hubla',
  name text,
  phone text,
  hubla_invoice_id text,                 -- fatura que liberou (ou desativou) por último
  hubla_product_ids text[],
  last_event_type text,
  last_event_at timestamptz,             -- data do status na Hubla; evento mais antigo que este é ignorado
  granted_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint mindx_extension_access_email_lower check (email = lower(email))
);

alter table public.mindx_extension_access enable row level security;
revoke all on public.mindx_extension_access from public, anon, authenticated;
grant select, insert, update, delete on public.mindx_extension_access to service_role;
drop policy if exists mindx_extension_access_backend_only on public.mindx_extension_access;
create policy mindx_extension_access_backend_only on public.mindx_extension_access for all to service_role using (true) with check (true);

-- Toda notificação recebida da Hubla, para conferir o formato (combo, order bump) e auditar.
create table if not exists public.hubla_webhook_events (
  id bigint generated always as identity primary key,
  received_at timestamptz not null default now(),
  idempotency_key text,                  -- cabeçalho x-hubla-idempotency
  sandbox boolean not null default false, -- cabeçalho x-hubla-sandbox (evento de teste)
  event_type text,
  invoice_id text,
  invoice_status text,
  email text,
  product_ids text[],
  outcome text,                          -- liberado | desativado | ignorado | erro
  detail text,
  payload jsonb
);
-- (se a tabela já existia sem estas colunas)
alter table public.hubla_webhook_events add column if not exists idempotency_key text;
alter table public.hubla_webhook_events add column if not exists sandbox boolean not null default false;
create index if not exists hubla_webhook_events_received_idx on public.hubla_webhook_events(received_at desc);
create index if not exists hubla_webhook_events_invoice_idx on public.hubla_webhook_events(invoice_id);

alter table public.hubla_webhook_events enable row level security;
revoke all on public.hubla_webhook_events from public, anon, authenticated;
grant select, insert, update, delete on public.hubla_webhook_events to service_role;
drop policy if exists hubla_webhook_events_backend_only on public.hubla_webhook_events;
create policy hubla_webhook_events_backend_only on public.hubla_webhook_events for all to service_role using (true) with check (true);

-- Login da extensão MindX: quem já entrava (funcionario / aluno_white_label ativos, via validate_user_login)
-- OU quem tem acesso ativo comprado na Hubla. validate_user_login fica como está porque outra extensão também usa.
create or replace function public.validate_mindx_login(email_input text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text := lower(trim(coalesce(email_input, '')));
begin
  if v_email = '' then
    return false;
  end if;
  if exists (select 1 from public.mindx_extension_access where email = v_email and active) then
    return true;
  end if;
  return coalesce(public.validate_user_login(v_email), false)
      or coalesce(public.validate_user_login(email_input), false);
end;
$$;

revoke all on function public.validate_mindx_login(text) from public, anon, authenticated;
grant execute on function public.validate_mindx_login(text) to service_role;
