-- Cadência por trilha (27/11): um registro por lead que entrou numa trilha (Publicidade, Comunidade ou Curso).
create table if not exists public.sdr_trilhas (
  lead_id text primary key,
  phone_key text,
  nome text,
  trilha text not null check (trilha in ('publicidade', 'comunidade', 'curso')),
  faturamento text,
  ads text,
  entrou_em timestamptz not null default now(),
  enviados jsonb not null default '[]'::jsonb,
  prazo_at timestamptz,
  proximo_cod text,
  proximo_em timestamptz,
  saiu_em timestamptz,
  motivo_saida text,
  updated_at timestamptz not null default now()
);
create index if not exists sdr_trilhas_ativos on public.sdr_trilhas (proximo_em) where saiu_em is null;
create index if not exists sdr_trilhas_phone on public.sdr_trilhas (phone_key);
alter table public.sdr_trilhas enable row level security;
