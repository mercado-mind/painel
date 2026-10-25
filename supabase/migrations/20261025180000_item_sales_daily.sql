-- Fase 2 do relatório semanal, versão diária (aprovado pelo Kaue em 25/10/2026).
-- Vendas por item e por dia, na mesma regra da curva ABC do painel
-- (data de fechamento, só pedidos pagos, devolução descontada). A curva ABC de
-- qualquer período sai somando os dias no banco. Acesso só pelo backend.
-- Substitui as tabelas semanais da versão anterior, que nunca receberam dados.

create table if not exists public.ml_item_sales_daily (
    owner_id uuid not null,
    metric_date date not null,               -- dia de fechamento do pedido (America/Sao_Paulo)
    item_id text not null,
    title text,
    revenue numeric(14,2) not null default 0,
    units numeric(12,2) not null default 0,
    orders integer not null default 0,
    source_version text not null default 'abc_rules_v1',
    collected_at timestamptz not null default now(),
    primary key (owner_id, metric_date, item_id)
);

create index if not exists ml_item_sales_daily_owner_date_idx
    on public.ml_item_sales_daily (owner_id, metric_date desc);

alter table public.ml_item_sales_daily enable row level security;

drop table if exists public.ml_item_abc_weekly;
drop table if exists public.ml_item_promotion_weekly;
