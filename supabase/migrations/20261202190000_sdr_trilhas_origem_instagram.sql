-- 02/12: trilha do Instagram (aplicada em produção em 02/12).
alter table public.sdr_trilhas add column if not exists origem text, add column if not exists material text;
