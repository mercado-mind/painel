-- Ligação marcada por período ("à tarde", "fim da manhã"): o horário é uma estimativa até o Henrique confirmar.
alter table public.sdr_agenda add column if not exists approx boolean not null default false;
