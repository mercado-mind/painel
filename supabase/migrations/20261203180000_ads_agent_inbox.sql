-- Caixa de coleta do Agente de Publicidade (03/12/2026).
-- Uma linha por conta e janela; a coleta do dia SOBRESCREVE a anterior (não acumula histórico).
-- Escrita só pelo worker do painel (service role). Leitura pelo agente com SELECT (service role / MCP).
create table if not exists public.ads_agent_inbox (
    owner_id     uuid        not null,
    janela       text        not null check (janela in ('30d', '15d', '7d', 'd1')),
    date_from    date        not null,
    date_to      date        not null,
    status       text        not null check (status in ('completo', 'parcial', 'erro')),
    payload      jsonb,
    warnings     jsonb       not null default '[]'::jsonb,
    error        text,
    ml_user_id   text,
    duration_ms  integer,
    collected_at timestamptz not null default now(),
    primary key (owner_id, janela)
);

comment on table public.ads_agent_inbox is
    'Caixa de coleta do Agente de Publicidade: campanhas e anúncios do ML Ads por conta e janela (30d/15d/7d/D-1), sobrescrita diariamente às 10h40. Sem histórico.';

alter table public.ads_agent_inbox enable row level security;
-- Sem políticas: anon e authenticated não leem nem escrevem; só o service role (que ignora RLS).
revoke all on public.ads_agent_inbox from anon, authenticated;

-- Leitura do Agente de Publicidade pelo usuário só-leitura das rotinas (em vez do service role).
do $$ begin
    if exists (select 1 from pg_roles where rolname = 'rotinas_leitura') then
        grant select on public.ads_agent_inbox to rotinas_leitura;
    end if;
end $$;
