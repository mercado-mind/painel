-- Alerta com código de 4 dígitos e id da mensagem (resposta marcando a mensagem) e pausa da trilha quando o lead responde.
alter table public.sdr_alertas_ligacao add column if not exists codigo text, add column if not exists msg_id text;
create index if not exists sdr_alertas_codigo on public.sdr_alertas_ligacao (codigo);
alter table public.sdr_trilhas add column if not exists pausado_em timestamptz, add column if not exists retomado_em timestamptz;
