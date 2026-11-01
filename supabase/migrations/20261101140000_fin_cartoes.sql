-- Financeiro: cartões de crédito (Pix / Cartão C6 / Cartão Asaas).
-- Cada compra no cartão guarda a data da compra (purchase_date) e o pagamento
-- (due_date) = vencimento da fatura em que ela cai. Caixa/DRE usam só o pagamento.
create table if not exists public.fin_cards (
    id bigserial primary key,
    name text not null unique,              -- "C6", "Asaas"; forma de pagamento = 'Cartão ' || name
    credit_limit numeric(12,2) not null default 0,
    closing_day integer not null check (closing_day between 1 and 31),
    due_day integer not null check (due_day between 1 and 31),
    active boolean not null default true,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);
alter table public.fin_cards enable row level security;

insert into public.fin_cards (name, credit_limit, closing_day, due_day) values
    ('C6', 5677.63, 14, 20),
    ('Asaas', 2500.00, 5, 10)
on conflict (name) do nothing;

alter table public.fin_expenses
    add column if not exists purchase_date date,
    add column if not exists card_id bigint references public.fin_cards(id),
    add column if not exists payment_date_manual boolean not null default false,
    add column if not exists installment_group uuid,
    add column if not exists installment_number integer,
    add column if not exists installment_total integer;
create index if not exists fin_expenses_card_due_idx on public.fin_expenses (card_id, due_date);

alter table public.fin_fixed_costs add column if not exists card_id bigint references public.fin_cards(id);

-- "Cartão Empresa" / "cartão" antigos = cartão C6.
update public.fin_expenses set payment_method = 'Cartão C6', card_id = (select id from public.fin_cards where name = 'C6')
 where lower(trim(payment_method)) in ('cartão empresa', 'cartao empresa', 'cartão', 'cartao');
update public.fin_fixed_costs set payment_method = 'Cartão C6', card_id = (select id from public.fin_cards where name = 'C6')
 where lower(trim(payment_method)) in ('cartão empresa', 'cartao empresa', 'cartão', 'cartao');
update public.fin_expenses set payment_method = 'Pix' where payment_method = 'pix';
