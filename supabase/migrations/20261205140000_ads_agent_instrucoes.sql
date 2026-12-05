-- Versões das instruções que o agente leu (texto exato). Cada execução guarda a versão em agent_runs.entrada->>'versao_instrucoes'.
create table if not exists public.ads_agent_instrucoes (
    versao text primary key,
    agent_slug text not null,
    texto text not null,
    criado_em timestamptz not null default now()
);
alter table public.ads_agent_instrucoes enable row level security;
