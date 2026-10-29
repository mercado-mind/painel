-- Marketing: cache incremental por dia (Meta Ads, Instagram, CRM).
-- A tela lê do banco; a API só é chamada para os dias que faltam (ou que ainda
-- mudam: hoje e os últimos dias). Somente backend (service_role).

-- Cobertura: quais dias de cada fonte já foram buscados e quando.
create table if not exists public.marketing_coverage (
  source text not null check (source in ('crm_leads','meta_insights','instagram_media')),
  scope text not null default 'all',            -- conta Meta / perfil Instagram / 'all'
  day date not null,
  fetched_at timestamptz not null default now(),
  primary key (source, scope, day)
);

-- Catálogo Meta (campanhas, conjuntos, anúncios) com nome/status/orçamento.
create table if not exists public.marketing_meta_entities (
  level text not null check (level in ('account','campaign','adset','ad')),
  id text not null,
  account_id text not null,
  name text not null,
  campaign_id text,
  adset_id text,
  status text,
  daily_budget numeric(14,2),
  currency text not null default 'BRL',
  updated_at timestamptz not null default now(),
  primary key (level, id)
);

-- Métricas diárias da Meta por entidade (time_increment=1).
create table if not exists public.marketing_meta_daily (
  day date not null,
  level text not null check (level in ('account','campaign','adset','ad')),
  entity_id text not null,
  account_id text not null,
  spend numeric(14,2) not null default 0,
  impressions bigint not null default 0,
  clicks bigint not null default 0,
  actions jsonb not null default '{}'::jsonb check (jsonb_typeof(actions) = 'object'),  -- {tipo_de_acao: quantidade}
  fetched_at timestamptz not null default now(),
  primary key (day, level, entity_id)
);
create index if not exists marketing_meta_daily_entity_idx on public.marketing_meta_daily(level, entity_id, day);

-- Publicações do Instagram.
create table if not exists public.marketing_instagram_posts (
  id text primary key,
  profile_id text not null,
  username text,
  caption text,
  media_type text,
  posted_at timestamptz not null,
  permalink text,
  likes integer not null default 0,
  comments integer not null default 0,
  fetched_at timestamptz not null default now()
);
create index if not exists marketing_instagram_posts_day_idx on public.marketing_instagram_posts(profile_id, posted_at desc);

-- Trava de preenchimento (uma busca por fonte/escopo por vez, entre instâncias). Sem intervalo mínimo:
-- o limite de 1 atualização manual por minuto continua em marketing_claim_sync.
create or replace function public.marketing_claim_fill(p_key text) returns uuid
language plpgsql security invoker set search_path = public, pg_catalog as $$
declare v_id uuid;
begin
  if length(p_key) not between 1 and 200 then raise exception 'Invalid fill key'; end if;
  perform pg_advisory_xact_lock(hashtextextended('marketing-fill:' || p_key, 0));
  update public.marketing_sync_runs set status='error', finished_at=now(), diagnostics='{"reason":"expired_lease"}'::jsonb
    where resource_key='fill:' || p_key and status='running' and lease_until <= now();
  if exists (select 1 from public.marketing_sync_runs where resource_key='fill:' || p_key and status='running') then return null; end if;
  insert into public.marketing_sync_runs(resource_key, lease_until) values ('fill:' || p_key, now() + interval '3 minutes') returning id into v_id;
  return v_id;
end $$;

alter table public.marketing_coverage enable row level security;
alter table public.marketing_meta_entities enable row level security;
alter table public.marketing_meta_daily enable row level security;
alter table public.marketing_instagram_posts enable row level security;
revoke all on public.marketing_coverage, public.marketing_meta_entities, public.marketing_meta_daily, public.marketing_instagram_posts from public, anon, authenticated;
grant select, insert, update, delete on public.marketing_coverage, public.marketing_meta_entities, public.marketing_meta_daily, public.marketing_instagram_posts to service_role;
create policy marketing_coverage_backend_only on public.marketing_coverage for all to service_role using (true) with check (true);
create policy marketing_meta_entities_backend_only on public.marketing_meta_entities for all to service_role using (true) with check (true);
create policy marketing_meta_daily_backend_only on public.marketing_meta_daily for all to service_role using (true) with check (true);
create policy marketing_instagram_posts_backend_only on public.marketing_instagram_posts for all to service_role using (true) with check (true);
revoke all on function public.marketing_claim_fill(text) from public, anon, authenticated;
grant execute on function public.marketing_claim_fill(text) to service_role;
