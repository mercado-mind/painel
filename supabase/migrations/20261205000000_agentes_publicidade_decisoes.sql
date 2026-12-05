-- Agente de Publicidade em simulação (PRJ-TI-014) e barramento de agentes (Padrão de Agentes de IA, degrau A).
-- agents / agent_runs / agent_events: mesmo desenho do DEV, agora em produção (cadastro, execuções e eventos de todos os agentes).
-- ads_agent_decisoes: cada decisão aprovada pelo validador (fase 1: nada é executado).
-- ads_agent_comparativos: avaliação do dono por decisão (concordo/discordo + comentário; o agente lê nas próximas rodadas).
-- ads_agent_padroes: padrões propostos a partir dos vereditos (promoção só com aprovação).
-- Aprovação: Kauê, 04/12/2026. Reversão no fim do arquivo.

create table if not exists public.agents (
    slug text primary key, nome text not null, setor text not null, descricao text,
    entrada_schema jsonb, saida_schema jsonb, ferramentas text[] not null default '{}', modelo text,
    requer_gate_humano boolean not null default false, permissoes jsonb, prompt_versao text, dono text,
    ativo boolean not null default true, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

create table if not exists public.agent_runs (
    id uuid primary key default gen_random_uuid(), trace_id uuid not null, parent_run_id uuid references public.agent_runs(id),
    agent_slug text not null, operacao text not null default 'invoke', status text not null default 'ok',
    entrada jsonb, saida jsonb, validacao jsonb, passou boolean, erros text[] not null default '{}', usage jsonb, modelo text,
    user_id uuid, iniciado_em timestamptz not null default now(), terminado_em timestamptz, duracao_ms integer
);
create index if not exists agent_runs_slug_inicio on public.agent_runs (agent_slug, iniciado_em desc);
create index if not exists agent_runs_trace on public.agent_runs (trace_id);

create table if not exists public.agent_events (
    id uuid primary key default gen_random_uuid(), tipo text not null, setor_origem text, agent_slug text, trace_id uuid,
    payload jsonb, status text not null default 'novo', created_at timestamptz not null default now(), processado_em timestamptz
);
create index if not exists agent_events_tipo on public.agent_events (tipo, created_at desc);

create table if not exists public.ads_agent_decisoes (
    id uuid primary key default gen_random_uuid(), run_id uuid, trace_id uuid, owner_id uuid not null, dia date not null,
    fase text not null default 'simulacao' check (fase in ('simulacao','execucao')),
    frente text not null check (frente in ('otimizacao_semanal','acompanhamento_diario','reestruturacao')),
    alvo_tipo text not null check (alvo_tipo in ('anuncio','campanha','conta')), alvo_id text not null, alvo_nome text,
    acao text not null, regra text not null, evidencia jsonb not null, tendencia text,
    confianca text not null check (confianca in ('Seguro','Provável','Suposição')),
    alternativa_descartada text, muda_se text, decisao jsonb not null, validacao jsonb not null,
    status text not null default 'registrada' check (status in ('registrada','rejeitada','executada','desfeita')),
    criado_em timestamptz not null default now(), unique (run_id, alvo_id, acao)
);
create index if not exists ads_agent_decisoes_dia on public.ads_agent_decisoes (dia desc, owner_id);

create table if not exists public.ads_agent_comparativos (
    id uuid primary key default gen_random_uuid(), decisao_id uuid references public.ads_agent_decisoes(id) on delete set null,
    owner_id uuid not null, dia date not null, alvo_id text not null,
    lado text not null check (lado in ('os_dois','diferente','so_agente','so_gestor')), acao_agente text, acao_gestor text,
    fonte_gestor text check (fonte_gestor in ('clickup','foto_diaria')),
    veredito text not null default 'pendente' check (veredito in ('pendente','agente_certo','gestor_certo','nenhum')),
    veredito_por text, comentario text, resultado_d7 jsonb, avaliado_em timestamptz, criado_em timestamptz not null default now(),
    unique (owner_id, dia, alvo_id)
);

create table if not exists public.ads_agent_padroes (
    id text primary key, titulo text not null, gatilho text not null, evidencia jsonb not null default '[]'::jsonb, acao text not null,
    resultado_d7 jsonb, status text not null default 'proposto' check (status in ('proposto','aprovado','rejeitado','promovido')),
    criterio_promocao jsonb, origem_comparativos uuid[] not null default '{}', criado_em timestamptz not null default now()
);

-- RLS ligado e nenhuma política: só o servidor (chave de serviço) lê e escreve.
do $$ declare t text; begin
  foreach t in array array['agents','agent_runs','agent_events','ads_agent_decisoes','ads_agent_comparativos','ads_agent_padroes'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    if exists (select 1 from pg_roles where rolname = 'rotinas_leitura') then execute format('grant select on public.%I to rotinas_leitura', t); end if;
  end loop;
end $$;

insert into public.agents (slug, nome, setor, descricao, ferramentas, modelo, requer_gate_humano, prompt_versao, dono) values
  ('pub-coletor', 'Coletor', 'publicidade', 'Código: coleta diária do Mercado Ads e foto diária.', '{mercado_ads_leitura}', null, false, null, 'Kauê'),
  ('pub-classificador', 'Classificador', 'publicidade', 'Código: sinais S1 a S12 da régua.', '{}', null, false, null, 'Kauê'),
  ('pub-estrategico', 'Estratégico', 'publicidade', 'v0 em código: metas do mês e tarefas do ClickUp definem a postura da conta.', '{client_goals,clickup_leitura}', null, false, 'v0', 'Kauê'),
  ('pub-decisor', 'Decisor', 'publicidade', 'Agente (IA): decide as exceções no formato padrão. Fase 1: simulação.', '{supabase_leitura}', 'claude-opus-5-5', false, '2026-12-05.1', 'Kauê'),
  ('pub-comparador', 'Comparador', 'publicidade', 'Código: agente × gestor nos quatro lados.', '{}', null, false, null, 'Kauê')
on conflict (slug) do nothing;

-- Reversão:
-- drop table public.ads_agent_padroes, public.ads_agent_comparativos, public.ads_agent_decisoes, public.agent_events, public.agent_runs, public.agents;
