alter table public.client_onboarding_links
    add column if not exists sheets_clients_synced_at timestamptz,
    add column if not exists sheets_access_synced_at timestamptz,
    add column if not exists submitted_client_name text,
    add column if not exists submitted_responsible_name text,
    add column if not exists submitted_responsible_phone text;

comment on column public.client_onboarding_links.sheets_clients_synced_at is
    'Checkpoint da atualização da aba Clientes no Google Sheets.';

comment on column public.client_onboarding_links.sheets_access_synced_at is
    'Checkpoint da atualização da aba acessos-ativos no Google Sheets.';
