-- Grupo de WhatsApp do cliente (onde o relatório semanal é enviado pela Evolution, número dedicado).
-- Mesmo papel do list_id (pasta do ClickUp): uma ligação por conta. Duas contas podem dividir o mesmo grupo (ex.: PAC e LM).
alter table public.ml_tokens add column if not exists whatsapp_group_jid text;
alter table public.ml_tokens add column if not exists whatsapp_group_name text;
alter table public.ml_tokens drop constraint if exists ml_tokens_whatsapp_group_jid_format;
alter table public.ml_tokens add constraint ml_tokens_whatsapp_group_jid_format
  check (whatsapp_group_jid is null or whatsapp_group_jid ~ '^[0-9-]+@g\.us$');
comment on column public.ml_tokens.whatsapp_group_jid is 'ID do grupo de WhatsApp do cliente (ex.: 120363...@g.us). Só o time altera, pela aba Clientes.';
