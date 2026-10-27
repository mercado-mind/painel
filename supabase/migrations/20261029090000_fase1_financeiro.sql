-- Fase 1 · Central: desfecho de renovação nos contratos + Financeiro (histórico do
-- banco financeiro, DRE). Produção só com aprovação explícita do Pedro.
-- Tabelas só do backend: RLS ligado, sem acesso para anon/authenticated.

-- Renovação explícita: "em negociação" ou "não renovado" (churn) com motivo.
alter table public.contracts add column if not exists renewal_outcome text;
alter table public.contracts add column if not exists renewal_outcome_reason text;
alter table public.contracts add column if not exists renewal_outcome_at date;
do $$ begin
    alter table public.contracts add constraint contracts_renewal_outcome check (renewal_outcome is null or renewal_outcome in ('em_negociacao','nao_renovado'));
exception when duplicate_object then null; end $$;
do $$ begin
    alter table public.contracts add constraint contracts_churn_reason check (renewal_outcome is distinct from 'nao_renovado' or coalesce(renewal_outcome_reason,'') <> '');
exception when duplicate_object then null; end $$;

-- Configuração do financeiro (imposto padrão, metas, divisão de caixa).
create table if not exists public.fin_config (
    key text primary key,
    value text not null,
    description text,
    updated_at timestamptz not null default now()
);

-- Contratos do financeiro antigo (referência e conferência; os vigentes estão em public.contracts).
create table if not exists public.fin_legacy_contracts (
    legacy_id bigint primary key,
    client text, client_legacy_id bigint, contract_id bigint references public.contracts(id),
    contract_model text, tag text, start_date date, end_date date, months integer,
    contract_value numeric(12,2), monthly_competence numeric(12,2), tax_value numeric(12,2), net_value numeric(12,2),
    advance_paid numeric(12,2), status text, payment_terms text, notes text, deleted_at timestamptz,
    imported_at timestamptz not null default now()
);

-- Entradas (recebimentos de clientes). legacy_source + legacy_id = importação idempotente.
create table if not exists public.fin_entries (
    id bigint generated always as identity primary key,
    source text not null check (source in ('financeiro_legado','asaas','manual')),
    legacy_source text, legacy_id bigint,
    contract_id bigint references public.contracts(id),
    legacy_contract_id bigint,
    client_name text,
    entry_date date not null,                      -- dia em que entrou no caixa
    amount numeric(12,2) not null,
    contract_model text,                           -- TCV | MRR
    tag text, payment_method text, notes text,
    created_by text,
    created_at timestamptz not null default now(),
    unique (legacy_source, legacy_id)
);
create index if not exists fin_entries_date_idx on public.fin_entries (entry_date);

-- Custos fixos (modelo de recorrência das saídas).
create table if not exists public.fin_fixed_costs (
    id bigint generated always as identity primary key,
    legacy_id bigint unique,
    description text not null, category text, cost_class text not null check (cost_class in ('operacao','crescimento','protecao')),
    monthly_value numeric(12,2), payment_method text, due_day integer, start_month date, end_month date,
    status text, funding_source text, notes text,
    created_at timestamptz not null default now()
);

-- Saídas (pagamentos de custos fixos e despesas avulsas).
create table if not exists public.fin_expenses (
    id bigint generated always as identity primary key,
    source text not null check (source in ('custo_fixo','avulsa','manual')),
    legacy_source text, legacy_id bigint,
    fixed_cost_id bigint references public.fin_fixed_costs(id),
    description text, category text,
    cost_class text not null check (cost_class in ('operacao','crescimento','protecao')),  -- "Operação" = custo operacional
    reference_month date,                          -- competência
    due_date date, paid_at date,
    planned_value numeric(12,2), actual_value numeric(12,2),
    status text not null check (status in ('pago','pendente','cancelado')),
    payment_method text, funding_source text, notes text,
    created_at timestamptz not null default now(),
    unique (legacy_source, legacy_id)
);
create index if not exists fin_expenses_month_idx on public.fin_expenses (reference_month);

-- Parcelas previstas do financeiro antigo (alimenta "a receber").
create table if not exists public.fin_installments (
    legacy_id bigint primary key,
    legacy_contract_id bigint, contract_id bigint references public.contracts(id),
    installment_number integer, amount numeric(12,2) not null, due_date date not null, notes text
);

alter table public.fin_config enable row level security;
alter table public.fin_legacy_contracts enable row level security;
alter table public.fin_entries enable row level security;
alter table public.fin_fixed_costs enable row level security;
alter table public.fin_expenses enable row level security;
alter table public.fin_installments enable row level security;
revoke all on table public.fin_config, public.fin_legacy_contracts, public.fin_entries, public.fin_fixed_costs, public.fin_expenses, public.fin_installments from anon, authenticated;
