-- Operação SDR: ficha do lead (qualificação em 10 perguntas e anotações de ligação do Henrique).
create table if not exists public.sdr_lead_qualificacao (
  lead_id text primary key,
  answers jsonb not null default '{}'::jsonb, -- { "1": "texto", ..., "10": "texto" }
  updated_by text,
  updated_at timestamptz not null default now()
);

create table if not exists public.sdr_lead_notas (
  id bigserial primary key,
  lead_id text not null,
  body text not null,
  author text,
  created_at timestamptz not null default now()
);
create index if not exists sdr_lead_notas_lead_idx on public.sdr_lead_notas(lead_id, created_at desc);

alter table public.sdr_lead_qualificacao enable row level security;
alter table public.sdr_lead_notas enable row level security;
grant select, insert, update, delete on public.sdr_lead_qualificacao, public.sdr_lead_notas to service_role;
grant usage, select on sequence public.sdr_lead_notas_id_seq to service_role;
create policy sdr_lead_qualificacao_backend_only on public.sdr_lead_qualificacao for all to service_role using (true) with check (true);
create policy sdr_lead_notas_backend_only on public.sdr_lead_notas for all to service_role using (true) with check (true);
