-- Metas por cliente passam a ser POR MÊS (antes era uma meta única por cliente).
-- Decisão do Pedro (24/11/2026): as 2 metas cadastradas em 23/11 são descartadas e o time recadastra por mês.
-- Chave nova: (owner_id, month), com month no formato AAAA-MM.
delete from public.client_goals;

alter table public.client_goals drop constraint if exists client_goals_pkey;
alter table public.client_goals add column if not exists month text not null;
alter table public.client_goals drop constraint if exists client_goals_month_format;
alter table public.client_goals add constraint client_goals_month_format check (month ~ '^\d{4}-(0[1-9]|1[0-2])$');
alter table public.client_goals add primary key (owner_id, month);

create index if not exists client_goals_month_idx on public.client_goals (month);
