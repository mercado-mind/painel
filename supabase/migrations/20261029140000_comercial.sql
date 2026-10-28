-- Comercial: cópia somente leitura do DataCrazy (negócios, leads, conversas Coex) + histórico de etapas.
create table if not exists public.crm_leads (
  id text primary key,
  name text,
  created_at timestamptz not null,
  source text,
  tags jsonb not null default '[]'::jsonb,
  campaign text,
  ad text,
  revenue text,
  marketplace text,
  synced_at timestamptz not null default now()
);
create index if not exists crm_leads_created_idx on public.crm_leads(created_at);

create table if not exists public.crm_businesses (
  id text primary key,
  lead_id text,
  lead_name text,
  pipeline_id text,
  pipeline_name text,
  stage_id text,
  stage_name text,
  status text,
  total numeric,
  attendant_name text,
  loss_reason text,
  last_moved_at timestamptz,
  first_seen_at timestamptz not null default now(),
  synced_at timestamptz not null default now()
);
create index if not exists crm_businesses_lead_idx on public.crm_businesses(lead_id);

-- Mudanças de etapa/status observadas a cada sincronização (o DataCrazy só guarda lastMovedAt).
create table if not exists public.crm_stage_events (
  id bigserial primary key,
  business_id text not null,
  lead_id text,
  from_stage text,
  to_stage text,
  from_status text,
  to_status text,
  moved_at timestamptz,
  observed_at timestamptz not null default now()
);
create index if not exists crm_stage_events_business_idx on public.crm_stage_events(business_id);

-- Foto diária da etapa de cada negócio.
create table if not exists public.crm_stage_snapshots (
  day date not null,
  business_id text not null,
  lead_id text,
  pipeline_name text,
  stage_name text,
  status text,
  attendant_name text,
  primary key (day, business_id)
);

create table if not exists public.crm_conversations (
  id text primary key,
  lead_id text,
  instance_id text,
  last_message_at timestamptz,
  messages_synced_until timestamptz,
  synced_at timestamptz not null default now()
);
create index if not exists crm_conversations_lead_idx on public.crm_conversations(lead_id);

-- Só metadados das mensagens (sem o texto): direção, horário e se é a mensagem automática do site.
create table if not exists public.crm_messages (
  id text primary key,
  conversation_id text not null,
  lead_id text,
  created_at timestamptz not null,
  inbound boolean not null,
  auto_site boolean not null default false
);
create index if not exists crm_messages_lead_idx on public.crm_messages(lead_id, created_at);

create table if not exists public.crm_config (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.crm_leads enable row level security;
alter table public.crm_businesses enable row level security;
alter table public.crm_stage_events enable row level security;
alter table public.crm_stage_snapshots enable row level security;
alter table public.crm_conversations enable row level security;
alter table public.crm_messages enable row level security;
alter table public.crm_config enable row level security;

-- Só o backend (service_role) lê e grava, como nas tabelas de Marketing.
revoke all on public.crm_leads, public.crm_businesses, public.crm_stage_events, public.crm_stage_snapshots, public.crm_conversations, public.crm_messages, public.crm_config from public, anon, authenticated;
grant select, insert, update, delete on public.crm_leads, public.crm_businesses, public.crm_stage_events, public.crm_stage_snapshots, public.crm_conversations, public.crm_messages, public.crm_config to service_role;
grant usage, select on sequence public.crm_stage_events_id_seq to service_role;
create policy crm_leads_backend_only on public.crm_leads for all to service_role using (true) with check (true);
create policy crm_businesses_backend_only on public.crm_businesses for all to service_role using (true) with check (true);
create policy crm_stage_events_backend_only on public.crm_stage_events for all to service_role using (true) with check (true);
create policy crm_stage_snapshots_backend_only on public.crm_stage_snapshots for all to service_role using (true) with check (true);
create policy crm_conversations_backend_only on public.crm_conversations for all to service_role using (true) with check (true);
create policy crm_messages_backend_only on public.crm_messages for all to service_role using (true) with check (true);
create policy crm_config_backend_only on public.crm_config for all to service_role using (true) with check (true);
