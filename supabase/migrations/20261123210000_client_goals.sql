-- Metas mensais por cliente (Controle Operacional › Configurações › Metas por cliente).
-- Faturamento e investimento em Ads são valores do mês; ROAS é o mínimo desejado; TACOS (%) é o máximo aceito.
create table if not exists public.client_goals (
  owner_id text primary key,
  revenue numeric(14,2) check (revenue is null or revenue >= 0),
  ads_investment numeric(14,2) check (ads_investment is null or ads_investment >= 0),
  roas numeric(8,2) check (roas is null or roas >= 0),
  tacos numeric(6,2) check (tacos is null or (tacos >= 0 and tacos <= 100)),
  updated_at timestamptz not null default now(),
  updated_by text
);
alter table public.client_goals enable row level security;
revoke all on public.client_goals from public, anon, authenticated;
grant select, insert, update, delete on public.client_goals to service_role;
drop policy if exists client_goals_backend_only on public.client_goals;
create policy client_goals_backend_only on public.client_goals for all to service_role using (true) with check (true);
