-- Financeiro › Configurações: alíquota de imposto com vigência por mês (mudar a partir do mês M não altera meses anteriores).
create table if not exists public.fin_tax_rates (
    id bigserial primary key,
    effective_month date not null unique,       -- primeiro dia do mês a partir do qual vale
    rate numeric(6,4) not null check (rate >= 0 and rate < 1),
    changed_by text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);
alter table public.fin_tax_rates enable row level security;

-- Valor atual (fin_config.tax_rate, padrão 6%) vale desde sempre.
insert into public.fin_tax_rates (effective_month, rate, changed_by)
select '2000-01-01', coalesce((select value::numeric from public.fin_config where key = 'tax_rate'), 0.06), 'migração'
on conflict (effective_month) do nothing;

-- Registro das mudanças (inclui exclusões): quem e quando.
create table if not exists public.fin_tax_rate_log (
    id bigserial primary key,
    action text not null check (action in ('criou', 'editou', 'excluiu')),
    effective_month date not null,
    rate numeric(6,4),
    previous_month date,
    previous_rate numeric(6,4),
    changed_by text,
    created_at timestamptz not null default now()
);
alter table public.fin_tax_rate_log enable row level security;
