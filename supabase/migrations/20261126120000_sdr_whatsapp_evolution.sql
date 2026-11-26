-- IA de atendimento pelo Evolution (26/11): as conversas com quem respondeu ficam guardadas no painel
-- (o DataCrazy pode ou não espelhar; o painel é a fonte do histórico dessas conversas).
create table if not exists public.sdr_wa_messages (
  id text primary key,                     -- id da mensagem no WhatsApp (o eco do webhook não duplica)
  instance text not null,                  -- instância do Evolution
  phone_key text not null,                 -- telefone normalizado (mesma regra do crm_leads.phone_key)
  phone text,                              -- número como o WhatsApp mandou (é para ele que a resposta vai)
  lead_id text,                            -- lead do CRM, quando achado pelo telefone
  from_me boolean not null,                -- true = saiu do nosso número
  source text not null default 'whatsapp', -- whatsapp (lead ou alguém no app) | ia | ia_datacrazy (plano B)
  body text not null default '',
  at timestamptz not null,
  push_name text,
  created_at timestamptz not null default now()
);
create index if not exists sdr_wa_messages_phone_idx on public.sdr_wa_messages(phone_key, at desc);
create index if not exists sdr_wa_messages_instance_idx on public.sdr_wa_messages(instance, at desc);
create index if not exists sdr_wa_messages_lead_idx on public.sdr_wa_messages(lead_id, at desc);
alter table public.sdr_wa_messages enable row level security;
grant select, insert, update on public.sdr_wa_messages to service_role;
drop policy if exists sdr_wa_messages_backend_only on public.sdr_wa_messages;
create policy sdr_wa_messages_backend_only on public.sdr_wa_messages for all to service_role using (true) with check (true);

-- Alerta de ligação para o Kaue (leads de R$ 30 mil+): um por lead; fora do horário fica pendente para a lista das 08:15.
create table if not exists public.sdr_alertas_ligacao (
  lead_id text primary key,
  lead_name text,
  revenue text,
  alerta boolean not null default true,     -- false = abaixo de R$ 30 mil (registrado só para não reler o lead)
  created_at timestamptz not null default now(),
  sent_at timestamptz,                     -- null = pendente (lista das 08:15)
  error text
);
alter table public.sdr_alertas_ligacao enable row level security;
grant select, insert, update on public.sdr_alertas_ligacao to service_role;
drop policy if exists sdr_alertas_ligacao_backend_only on public.sdr_alertas_ligacao;
create policy sdr_alertas_ligacao_backend_only on public.sdr_alertas_ligacao for all to service_role using (true) with check (true);
