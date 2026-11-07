-- Operação SDR: agenda de ligações do Henrique (horário combinado com o lead) e os lembretes automáticos.
create table if not exists public.sdr_agenda (
  id bigserial primary key,
  lead_id text not null,
  lead_name text,
  at timestamptz not null,                 -- horário combinado da ligação
  status text not null default 'agendada', -- agendada | feita | nao_atendeu | remarcada | cancelada
  source text not null default 'henrique', -- lead_botao | henrique
  note text,
  remind30_at timestamptz,                 -- quando o lembrete de 30 min foi enviado
  remind5_at timestamptz,
  calling_at timestamptz,                  -- quando o "já tô te ligando" foi enviado
  remind_error text,
  created_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists sdr_agenda_at_idx on public.sdr_agenda(at);
create index if not exists sdr_agenda_lead_idx on public.sdr_agenda(lead_id, status);
alter table public.sdr_agenda enable row level security;
grant select, insert, update, delete on public.sdr_agenda to service_role;
grant usage, select on sequence public.sdr_agenda_id_seq to service_role;
create policy sdr_agenda_backend_only on public.sdr_agenda for all to service_role using (true) with check (true);
