-- Histórico da cadência D1-D7: quando cada lead entrou e saiu, para medir resposta e conversão por dia.
create table if not exists public.sdr_cadencia_leads (
  lead_id text primary key,
  entrou_em timestamptz not null default now(),
  saiu_em timestamptz,
  lote text
);
alter table public.sdr_cadencia_leads enable row level security;
