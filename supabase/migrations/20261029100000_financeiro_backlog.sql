-- Financeiro (backlog 28/10): valor do lançamento editado à mão não é sobrescrito
-- pelo custo fixo; entrada manual ligada a uma cobrança (fatura) do Asaas.
alter table public.fin_expenses add column if not exists manual_override boolean not null default false;
alter table public.fin_entries add column if not exists contract_receipt_id bigint references public.contract_receipts(id);
create index if not exists fin_entries_receipt_idx on public.fin_entries(contract_receipt_id);
