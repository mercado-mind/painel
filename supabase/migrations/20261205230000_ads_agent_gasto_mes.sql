-- Gasto de Ads do mês até ontem, exato (leitura das campanhas no Mercado Ads, dia 1 até ontem). Base da projeção da meta.
create table if not exists public.ads_agent_gasto_mes (
    owner_id uuid not null,
    mes text not null,
    ate date not null,
    custo numeric not null default 0,
    receita numeric not null default 0,
    atualizado_em timestamptz not null default now(),
    primary key (owner_id, mes)
);
alter table public.ads_agent_gasto_mes enable row level security;
