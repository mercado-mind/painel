-- Fase 1 · Central: pagadores, vínculos, contratos, recebimentos e execuções de integração.
-- Produção só com aprovação explícita do Pedro (via coordenador). DEV/homologação liberados.
-- Modelo (Pedro, 27/10): pré-pago (TCV) = pagamento único adiantado; mensal = projeto com
-- prazo (normalmente 6 meses) pago em parcelas mensais. Data de fim obrigatória nos dois.
-- Padrão do painel: tabelas só do backend (service role); RLS ligado e sem acesso
-- para anon/authenticated. O backend checa admin ativo (requireAdmin) em toda rota.

create extension if not exists pgcrypto;

-- Pessoa/empresa que paga (uma pessoa pode ter várias lojas e vários contratos).
create table if not exists public.payers (
    id uuid primary key default gen_random_uuid(),
    name text not null,
    document text,                          -- CPF/CNPJ só dígitos
    document_type text check (document_type in ('cpf','cnpj')),
    asaas_customer_ids text[] not null default '{}', -- duplicados do Asaas agrupados pela mesma pessoa
    email text,
    phone text,                             -- E.164 sem '+', ex.: 5511999999999
    notes text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint payers_document_digits check (document is null or document ~ '^[0-9]{11}$|^[0-9]{14}$')
);
create unique index if not exists payers_document_uidx on public.payers (document) where document is not null;

-- Loja do painel (ml_tokens) ↔ pagador ↔ ids externos, com método e quem confirmou.
create table if not exists public.client_links (
    id bigint generated always as identity primary key,
    ml_token_id uuid references public.ml_tokens(id),   -- loja no painel (null = loja ainda sem ml_tokens, ex.: Pretty Little)
    store_name text not null,
    payer_id uuid references public.payers(id),
    system text not null check (system in ('painel','financeiro','asaas','datacrazy','clickup')),
    external_id text,
    external_name text,
    match_method text not null check (match_method in ('cnpj','cpf','telefone','nome','crm','responsavel','pedro')),
    confidence text not null check (confidence in ('alta','media','baixa')),
    confirmed_by text,
    confirmed_at timestamptz,
    created_at timestamptz not null default now()
);

-- Contratos (vários por loja; o vigente alimenta data_inicio/data_conclusao/format_contrat em ml_tokens).
create table if not exists public.contracts (
    id bigint generated always as identity primary key,
    ml_token_id uuid references public.ml_tokens(id),
    store_name text not null,
    payer_id uuid references public.payers(id),
    billing text not null check (billing in ('pre_pago','mensal')),
    kind text not null check (kind in ('novo','conversao','renovacao','expansao')),
    origin text not null default 'nao_informada',      -- trafego_pago | indicacao | organico | outbound | nao_informada
    plan text,
    total_value numeric(12,2),                         -- pré-pago: valor do pacote
    monthly_value numeric(12,2),                       -- mensal: mensalidade; pré-pago: total ÷ meses
    months integer,                                   -- duração em meses (parcelas do mensal)
    setup_fee numeric(12,2),                          -- taxa de implantação (1º pagamento; as parcelas começam no mês seguinte)
    notes text,
    start_date date not null,
    end_date date not null,
    previous_contract_id bigint references public.contracts(id),
    status text not null default 'ativo' check (status in ('ativo','encerrado','renovado','cancelado')),
    cancelled_at date,
    cancel_reason text,
    legacy_financeiro_id bigint,                       -- dzero_contracts.id de origem
    autentique_document_id text,
    created_by text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint contracts_setup_fee check (setup_fee is null or (setup_fee > 0 and billing = 'mensal')),
    constraint contracts_dates check (end_date is null or end_date >= start_date),
    constraint contracts_renewal_needs_previous check (kind <> 'renovacao' or previous_contract_id is not null),
    constraint contracts_cancel_fields check (status <> 'cancelado' or (cancelled_at is not null and coalesce(cancel_reason,'') <> '')),
    constraint contracts_value check ((billing = 'pre_pago' and total_value is not null) or (billing = 'mensal' and monthly_value is not null)),
    constraint contracts_store_or_flag check (ml_token_id is not null or store_name is not null)
);
create index if not exists contracts_ml_token_idx on public.contracts (ml_token_id);
create index if not exists contracts_end_idx on public.contracts (end_date) where status = 'ativo';

-- Proibido excluir contrato: cancelar = status + data + motivo.
create or replace function public.contracts_block_delete() returns trigger language plpgsql as $$
begin
    raise exception 'Contrato não pode ser excluído; cancele com data e motivo.';
end $$;
drop trigger if exists contracts_no_delete on public.contracts;
create trigger contracts_no_delete before delete on public.contracts for each row execute function public.contracts_block_delete();

-- Recebimentos: do Asaas (webhook/conferência) ou manuais (exceções).
create table if not exists public.contract_receipts (
    id bigint generated always as identity primary key,
    contract_id bigint references public.contracts(id),
    payer_id uuid references public.payers(id),
    source text not null check (source in ('asaas','manual','financeiro_legado')),
    asaas_payment_id text unique,
    asaas_customer_id text,
    status text not null check (status in ('pendente','recebido','confirmado','vencido','estornado','cancelado')),
    amount numeric(12,2) not null,
    net_amount numeric(12,2),
    due_date date,
    paid_at date,
    billing_type text,                                 -- PIX, BOLETO, CREDIT_CARD...
    description text,
    manual_reason text,
    created_by text,
    raw jsonb,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint receipts_manual_reason check (source <> 'manual' or coalesce(manual_reason,'') <> '')
);
create index if not exists client_links_store_idx on public.client_links (ml_token_id);
create index if not exists contract_receipts_contract_idx on public.contract_receipts (contract_id);
create index if not exists contract_receipts_due_idx on public.contract_receipts (due_date);

-- Registro de cada sincronização (saúde das integrações).
create table if not exists public.integration_runs (
    id bigint generated always as identity primary key,
    integration text not null,                         -- asaas | datacrazy | meta | autentique
    kind text not null,                                -- webhook | sync | backfill
    started_at timestamptz not null default now(),
    finished_at timestamptz,
    ok boolean,
    rows_read integer default 0,
    rows_written integer default 0,
    error text
);

alter table public.payers enable row level security;
alter table public.client_links enable row level security;
alter table public.contracts enable row level security;
alter table public.contract_receipts enable row level security;
alter table public.integration_runs enable row level security;
revoke all on table public.payers, public.client_links, public.contracts, public.contract_receipts, public.integration_runs from anon, authenticated;

comment on table public.contracts is 'Backend-only (admin): contratos por loja; não exclui (trigger); data de fim obrigatória; pré-pago = 1 pagamento, mensal = parcelas.';
