alter table public.ml_client_commerce_daily
    add column if not exists ads_revenue numeric(16, 2),
    add column if not exists ads_investment numeric(16, 2),
    add column if not exists roas numeric(16, 6),
    add column if not exists tacos numeric(16, 6),
    add column if not exists ads_organic_revenue numeric(16, 2),
    add column if not exists ads_source_version text,
    add column if not exists ads_audit_data jsonb,
    add column if not exists ads_collected_at timestamptz;

do $$
begin
    if not exists (select 1 from pg_constraint where conname = 'ml_client_commerce_daily_ads_revenue_nonnegative') then
        alter table public.ml_client_commerce_daily add constraint ml_client_commerce_daily_ads_revenue_nonnegative check (ads_revenue is null or ads_revenue >= 0);
    end if;
    if not exists (select 1 from pg_constraint where conname = 'ml_client_commerce_daily_ads_investment_nonnegative') then
        alter table public.ml_client_commerce_daily add constraint ml_client_commerce_daily_ads_investment_nonnegative check (ads_investment is null or ads_investment >= 0);
    end if;
    if not exists (select 1 from pg_constraint where conname = 'ml_client_commerce_daily_roas_nonnegative') then
        alter table public.ml_client_commerce_daily add constraint ml_client_commerce_daily_roas_nonnegative check (roas is null or roas >= 0);
    end if;
    if not exists (select 1 from pg_constraint where conname = 'ml_client_commerce_daily_tacos_nonnegative') then
        alter table public.ml_client_commerce_daily add constraint ml_client_commerce_daily_tacos_nonnegative check (tacos is null or tacos >= 0);
    end if;
    if not exists (select 1 from pg_constraint where conname = 'ml_client_commerce_daily_ads_organic_revenue_nonnegative') then
        alter table public.ml_client_commerce_daily add constraint ml_client_commerce_daily_ads_organic_revenue_nonnegative check (ads_organic_revenue is null or ads_organic_revenue >= 0);
    end if;
end $$;

comment on column public.ml_client_commerce_daily.ads_revenue is 'Faturamento atribuido a Product Ads (total_amount).';
comment on column public.ml_client_commerce_daily.ads_investment is 'Investimento em Product Ads (cost).';
comment on column public.ml_client_commerce_daily.roas is 'ROAS diario informado pelo Mercado Livre.';
comment on column public.ml_client_commerce_daily.tacos is 'TACOS diario informado pelo Mercado Livre.';
comment on column public.ml_client_commerce_daily.ads_organic_revenue is 'Receita organica retornada por Product Ads, preservada para consolidar TACOS sem medias simples.';
