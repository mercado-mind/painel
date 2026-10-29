-- Development target: PAINEL MIND - DEV (xixiqxoxrhgmwarczrfb).
-- Backend-only access. No provider credentials or raw contact payloads are stored.
create table public.marketing_leads (
  lead_id text primary key,
  created_at timestamptz not null,
  name text not null,
  source_channel text,
  utm_source text,
  utm_medium text,
  utm_campaign text,
  utm_term text,
  utm_content text,
  tags jsonb not null default '[]'::jsonb check (jsonb_typeof(tags) = 'array'),
  commercial jsonb not null default '[]'::jsonb check (jsonb_typeof(commercial) = 'array'),
  revenue_label text not null default 'Não informado',
  marketplace_status text not null default 'Não informado' check (marketplace_status in ('Sim','Não','Não informado')),
  active boolean not null default true,
  synced_at timestamptz not null default now(),
  constraint marketing_leads_has_utm check (coalesce(nullif(btrim(utm_source),''), nullif(btrim(utm_medium),''), nullif(btrim(utm_campaign),''), nullif(btrim(utm_term),''), nullif(btrim(utm_content),'')) is not null)
);
create index marketing_leads_created_idx on public.marketing_leads(created_at desc, lead_id) where active;
create index marketing_leads_campaign_idx on public.marketing_leads(utm_campaign, created_at desc) where active;
create index marketing_leads_ad_idx on public.marketing_leads(utm_content, created_at desc) where active;
create index marketing_leads_revenue_idx on public.marketing_leads(revenue_label, created_at desc) where active;
create index marketing_leads_marketplace_idx on public.marketing_leads(marketplace_status, created_at desc) where active;

create table public.marketing_snapshots (
  snapshot_key text primary key,
  dataset text not null check (dataset in ('crm','meta','overview','funds')),
  since date,
  until date,
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  complete boolean not null default false,
  fetched_at timestamptz not null default now(),
  saved_at timestamptz not null default now(),
  check ((since is null and until is null) or (since is not null and until is not null and since <= until))
);
create index marketing_snapshots_period_idx on public.marketing_snapshots(dataset, since, until, fetched_at desc);

create table public.marketing_sync_runs (
  id uuid primary key default gen_random_uuid(),
  resource_key text not null,
  status text not null default 'running' check (status in ('running','complete','partial','error')),
  started_at timestamptz not null default now(),
  lease_until timestamptz not null default (now() + interval '5 minutes'),
  finished_at timestamptz,
  diagnostics jsonb not null default '{}'::jsonb
);
create unique index marketing_sync_one_running_idx on public.marketing_sync_runs(resource_key) where status = 'running';
create index marketing_sync_recent_idx on public.marketing_sync_runs(resource_key, started_at desc);

alter table public.marketing_leads enable row level security;
alter table public.marketing_snapshots enable row level security;
alter table public.marketing_sync_runs enable row level security;
revoke all on public.marketing_leads, public.marketing_snapshots, public.marketing_sync_runs from public, anon, authenticated;
grant select, insert, update, delete on public.marketing_leads, public.marketing_snapshots, public.marketing_sync_runs to service_role;
create policy marketing_leads_backend_only on public.marketing_leads for all to service_role using (true) with check (true);
create policy marketing_snapshots_backend_only on public.marketing_snapshots for all to service_role using (true) with check (true);
create policy marketing_sync_backend_only on public.marketing_sync_runs for all to service_role using (true) with check (true);

create function public.marketing_claim_sync(p_resource_key text) returns uuid
language plpgsql security invoker set search_path = public, pg_catalog as $$
declare v_id uuid;
begin
  if length(p_resource_key) not between 1 and 200 then raise exception 'Invalid sync resource'; end if;
  perform pg_advisory_xact_lock(hashtextextended('marketing:' || p_resource_key, 0));
  update public.marketing_sync_runs set status='error', finished_at=now(), diagnostics='{"reason":"expired_lease"}'::jsonb
    where resource_key=p_resource_key and status='running' and lease_until <= now();
  if exists (select 1 from public.marketing_sync_runs where resource_key=p_resource_key and
    (status='running' or finished_at > now() - interval '60 seconds')) then return null; end if;
  insert into public.marketing_sync_runs(resource_key) values (p_resource_key) returning id into v_id;
  return v_id;
end $$;

create function public.marketing_save_lead_window(p_run_id uuid, p_since date, p_until date, p_crm jsonb, p_meta jsonb)
returns void language plpgsql security invoker set search_path = public, pg_catalog as $$
declare v_run public.marketing_sync_runs; v_lead jsonb; v_ids text[] := array[]::text[];
begin
  if p_since is null or p_until is null or p_since > p_until or jsonb_typeof(p_crm->'leads') is distinct from 'array' or jsonb_typeof(p_meta) is distinct from 'object' then raise exception 'Invalid lead window'; end if;
  select * into v_run from public.marketing_sync_runs where id=p_run_id for update;
  if not found or v_run.status <> 'running' or v_run.lease_until <= now() or v_run.resource_key <> 'leads:' || p_since::text || ':' || p_until::text then
    raise exception 'Invalid or expired sync lease';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('marketing:lead_write',0));
  for v_lead in select value from jsonb_array_elements(p_crm->'leads') loop
    if coalesce(nullif(btrim(v_lead->'utms'->>'utm_source'),''),nullif(btrim(v_lead->'utms'->>'utm_medium'),''),nullif(btrim(v_lead->'utms'->>'utm_campaign'),''),nullif(btrim(v_lead->'utms'->>'utm_term'),''),nullif(btrim(v_lead->'utms'->>'utm_content'),'')) is null then continue; end if;
    if (v_lead->>'createdAt')::timestamptz < (p_since::timestamp at time zone 'UTC') or
      (v_lead->>'createdAt')::timestamptz >= ((p_until + 1)::timestamp at time zone 'UTC') then raise exception 'Lead outside sync window'; end if;
    v_ids := array_append(v_ids, v_lead->>'id');
    insert into public.marketing_leads(lead_id,created_at,name,source_channel,utm_source,utm_medium,utm_campaign,utm_term,utm_content,tags,commercial,revenue_label,marketplace_status,active,synced_at)
    values(v_lead->>'id',(v_lead->>'createdAt')::timestamptz,v_lead->>'name',v_lead->>'source',v_lead->'utms'->>'utm_source',v_lead->'utms'->>'utm_medium',v_lead->'utms'->>'utm_campaign',v_lead->'utms'->>'utm_term',v_lead->'utms'->>'utm_content',coalesce(v_lead->'tags','[]'::jsonb),coalesce(v_lead->'commercial','[]'::jsonb),coalesce(v_lead->'profile'->>'revenue','Não informado'),coalesce(v_lead->'profile'->>'marketplace','Não informado'),true,now())
    on conflict (lead_id) do update set created_at=excluded.created_at,name=excluded.name,source_channel=excluded.source_channel,utm_source=excluded.utm_source,utm_medium=excluded.utm_medium,utm_campaign=excluded.utm_campaign,utm_term=excluded.utm_term,utm_content=excluded.utm_content,tags=excluded.tags,commercial=excluded.commercial,revenue_label=excluded.revenue_label,marketplace_status=excluded.marketplace_status,active=true,synced_at=now();
  end loop;
  if coalesce((p_crm->>'complete')::boolean,false) then
    update public.marketing_leads set active=false, synced_at=now() where active and
      created_at >= (p_since::timestamp at time zone 'UTC') and created_at < ((p_until + 1)::timestamp at time zone 'UTC') and not (lead_id=any(v_ids));
  end if;
  insert into public.marketing_snapshots(snapshot_key,dataset,since,until,payload,complete,fetched_at)
    values('crm:'||p_since::text||':'||p_until::text,'crm',p_since,p_until,p_crm-'leads',coalesce((p_crm->>'complete')::boolean,false),coalesce((p_crm->>'fetchedAt')::timestamptz,now())),
          ('meta:'||p_since::text||':'||p_until::text,'meta',p_since,p_until,p_meta,coalesce((p_meta->>'complete')::boolean,false),now())
    on conflict(snapshot_key) do update set payload=excluded.payload,complete=excluded.complete,fetched_at=excluded.fetched_at,saved_at=now();
  update public.marketing_sync_runs set status=case when coalesce((p_crm->>'complete')::boolean,false) and coalesce((p_meta->>'complete')::boolean,false) then 'complete' else 'partial' end,
    finished_at=now(),diagnostics=jsonb_build_object('leads_saved',cardinality(v_ids),'crm_complete',p_crm->'complete','meta_complete',p_meta->'complete') where id=p_run_id;
end $$;

create function public.marketing_save_snapshot(p_run_id uuid, p_snapshot_key text, p_dataset text, p_payload jsonb, p_complete boolean, p_since date default null, p_until date default null)
returns void language plpgsql security invoker set search_path = public, pg_catalog as $$
declare v_run public.marketing_sync_runs;
begin
  if p_dataset not in ('funds','overview') then raise exception 'Invalid snapshot dataset'; end if;
  select * into v_run from public.marketing_sync_runs where id=p_run_id for update;
  if not found or v_run.status <> 'running' or v_run.lease_until <= now() or v_run.resource_key <> p_snapshot_key then raise exception 'Invalid or expired sync lease'; end if;
  insert into public.marketing_snapshots(snapshot_key,dataset,since,until,payload,complete,fetched_at)
    values(p_snapshot_key,p_dataset,p_since,p_until,p_payload,p_complete,now())
    on conflict(snapshot_key) do update set payload=excluded.payload,complete=excluded.complete,fetched_at=excluded.fetched_at,saved_at=now();
  update public.marketing_sync_runs set status=case when p_complete then 'complete' else 'partial' end,finished_at=now() where id=p_run_id;
end $$;

revoke all on function public.marketing_claim_sync(text), public.marketing_save_lead_window(uuid,date,date,jsonb,jsonb), public.marketing_save_snapshot(uuid,text,text,jsonb,boolean,date,date) from public, anon, authenticated;
grant execute on function public.marketing_claim_sync(text), public.marketing_save_lead_window(uuid,date,date,jsonb,jsonb), public.marketing_save_snapshot(uuid,text,text,jsonb,boolean,date,date) to service_role;
