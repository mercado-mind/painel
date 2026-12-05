-- Grupo do Mercado Ads → anúncios (MLBs). Resolve catálogo e User Product para achar preço e estoque
-- no ml_listings. Atualizado pela coleta só para grupos novos ou com mais de 7 dias.
create table if not exists public.ads_agent_itens (
    owner_id uuid not null,
    ad_group_id text not null,
    item_id text not null default '',
    price numeric,
    status text not null default '',
    atualizado_em timestamptz not null default now(),
    primary key (owner_id, ad_group_id, item_id)
);
create index if not exists ads_agent_itens_item_idx on public.ads_agent_itens (owner_id, item_id);
alter table public.ads_agent_itens enable row level security;
revoke all on public.ads_agent_itens from anon, authenticated;
do $$ begin
    if exists (select 1 from pg_roles where rolname = 'rotinas_leitura') then
        grant select on public.ads_agent_itens to rotinas_leitura;
    end if;
end $$;
