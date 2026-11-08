-- Agenda de ligações: histórico de cada ligação (quem criou, quem remarcou, de qual horário para qual) e a mensagem do lead que originou o horário.
alter table public.sdr_agenda
  add column if not exists history jsonb not null default '[]'::jsonb,
  add column if not exists source_msg_id text;
