-- Livro do gasto diário de Ads por conta (janela "ontem" de cada coleta). Base da projeção da meta de investimento do mês.
create table if not exists public.ads_agent_gasto_dia (
    owner_id uuid not null,
    dia date not null,
    custo numeric not null default 0,
    receita numeric not null default 0,
    atualizado_em timestamptz not null default now(),
    primary key (owner_id, dia)
);
alter table public.ads_agent_gasto_dia enable row level security;
