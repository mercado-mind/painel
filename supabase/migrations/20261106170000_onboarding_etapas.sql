-- Onboarding do cliente no mesmo link: depois do formulário, 3 etapas
-- (conectar o Mercado Livre, liberar acesso de colaborador, enviar a planilha de custo).
alter table public.client_onboarding_links
    add column if not exists ml_oauth_state text unique,               -- estado do login no Mercado Livre iniciado pelo link
    add column if not exists collaborator_invited_at timestamptz,      -- cliente marcou "já enviei o convite"
    add column if not exists collaborator_confirmed_at timestamptz,    -- time confirmou que aceitou o convite
    add column if not exists collaborator_confirmed_by text,
    add column if not exists cost_sheet_path text,                     -- arquivo no bucket onboarding-custos
    add column if not exists cost_sheet_name text,
    add column if not exists cost_sheet_url text,                      -- ou link do Google Planilhas
    add column if not exists cost_sheet_at timestamptz,
    add column if not exists cost_sheet_later_at timestamptz;          -- cliente escolheu "envio depois"

insert into storage.buckets (id, name, public, file_size_limit)
values ('onboarding-custos', 'onboarding-custos', false, 20971520)
on conflict (id) do nothing;
