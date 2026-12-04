-- Foto diária do estado das campanhas e anúncios (Agente de Publicidade, PRJ-TI-013/014).
-- ads_agent_estado: 1 linha por conta, sobrescrita todo dia (foto atual + a do dia anterior).
-- ads_agent_mudancas: só o que mudou entre um dia e o outro (histórico pequeno, fica guardado).

create table if not exists public.ads_agent_estado (
    owner_id uuid primary key,
    dia date not null,
    estado jsonb not null,
    dia_anterior date,
    estado_anterior jsonb,
    atualizado_em timestamptz not null default now()
);

create table if not exists public.ads_agent_mudancas (
    id bigserial primary key,
    owner_id uuid not null,
    dia date not null,
    dia_anterior date not null,
    origem text not null check (origem in ('gestor', 'sistema')),
    tipo text not null,
    entidade text not null check (entidade in ('campanha', 'anuncio')),
    entidade_id text not null,
    nome text not null default '',
    campanha text not null default '',
    antes text not null default '',
    depois text not null default '',
    criado_em timestamptz not null default now(),
    unique (owner_id, dia, entidade, entidade_id, tipo)
);

create index if not exists ads_agent_mudancas_dia_idx on public.ads_agent_mudancas (dia desc);
create index if not exists ads_agent_mudancas_owner_idx on public.ads_agent_mudancas (owner_id, dia desc);

alter table public.ads_agent_estado enable row level security;
alter table public.ads_agent_mudancas enable row level security;
revoke all on public.ads_agent_estado from anon, authenticated;
revoke all on public.ads_agent_mudancas from anon, authenticated;
revoke all on sequence public.ads_agent_mudancas_id_seq from anon, authenticated;

do $$ begin
    if exists (select 1 from pg_roles where rolname = 'rotinas_leitura') then
        grant select on public.ads_agent_estado to rotinas_leitura;
        grant select on public.ads_agent_mudancas to rotinas_leitura;
    end if;
end $$;
