-- Onboarding: quando o cliente pediu a sincronização dos anúncios depois de conectar o Mercado Livre.
alter table public.client_onboarding_links
    add column if not exists ml_sync_requested_at timestamptz;
