-- Financeiro: tipo de custo explícito (Fixo / Variável), pedido do Pedro em 01/11.
-- Padrão dos existentes: custos fixos cadastrados (e os lançamentos gerados por eles) = fixo; avulsos = variável.
alter table public.fin_fixed_costs add column if not exists cost_type text;
alter table public.fin_expenses add column if not exists cost_type text;

update public.fin_fixed_costs set cost_type = 'fixo' where cost_type is null;
update public.fin_expenses set cost_type = case when source = 'custo_fixo' then 'fixo' else 'variavel' end where cost_type is null;

alter table public.fin_fixed_costs alter column cost_type set default 'fixo';
alter table public.fin_fixed_costs alter column cost_type set not null;
alter table public.fin_expenses alter column cost_type set default 'variavel';
alter table public.fin_expenses alter column cost_type set not null;
do $$ begin
  alter table public.fin_fixed_costs add constraint fin_fixed_costs_cost_type_check check (cost_type in ('fixo', 'variavel'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.fin_expenses add constraint fin_expenses_cost_type_check check (cost_type in ('fixo', 'variavel'));
exception when duplicate_object then null; end $$;
