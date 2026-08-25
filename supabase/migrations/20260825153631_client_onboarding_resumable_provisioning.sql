alter table public.client_onboarding_links
    add column if not exists market_research_quantity integer,
    add column if not exists advertising_quantity integer,
    add column if not exists provisioning_state jsonb not null default '{}'::jsonb,
    add column if not exists panel_created_at timestamptz,
    add column if not exists clickup_tasks_created_at timestamptz,
    add column if not exists sheets_synced_at timestamptz;

alter table public.client_onboarding_links
    drop constraint if exists client_onboarding_links_market_research_quantity_check,
    drop constraint if exists client_onboarding_links_advertising_quantity_check;

alter table public.client_onboarding_links
    add constraint client_onboarding_links_market_research_quantity_check
        check (market_research_quantity is null or market_research_quantity >= 0),
    add constraint client_onboarding_links_advertising_quantity_check
        check (advertising_quantity is null or advertising_quantity >= 0);

comment on column public.client_onboarding_links.provisioning_state is
    'Server-only checkpoints and external resource IDs used to resume onboarding without duplicates.';
