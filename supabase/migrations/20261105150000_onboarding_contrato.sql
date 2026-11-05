-- Formulário de cliente: dados do contrato informados na geração do link.
-- Depois que o cliente envia o formulário, o painel cria o cliente (como hoje) e em seguida o contrato em "contracts".
alter table public.client_onboarding_links
    add column if not exists contract_format text check (contract_format in ('TCV', 'MRR')),
    add column if not exists contract_value numeric(12, 2) check (contract_value > 0),
    add column if not exists contract_start date,
    add column if not exists contract_end date,
    add column if not exists contract_id bigint references public.contracts(id),
    add column if not exists ml_token_id uuid references public.ml_tokens(id);
