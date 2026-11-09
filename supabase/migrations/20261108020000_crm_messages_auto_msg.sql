-- Mensagem automática nossa (template do quiz): não conta como contato do Henrique. Já aplicada em homologação e produção.
alter table public.crm_messages add column if not exists auto_msg boolean not null default false;
