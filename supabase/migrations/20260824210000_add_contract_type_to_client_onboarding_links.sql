alter table public.client_onboarding_links
    add column if not exists contract_type text;

update public.client_onboarding_links
set contract_type = 'monthly'
where contract_type is null;

alter table public.client_onboarding_links
    alter column contract_type set default 'monthly',
    alter column contract_type set not null;

alter table public.client_onboarding_links
    drop constraint if exists client_onboarding_links_contract_type_check;

alter table public.client_onboarding_links
    add constraint client_onboarding_links_contract_type_check
    check (contract_type in ('d0', 'monthly'));
