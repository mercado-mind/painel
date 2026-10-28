-- Detalhes do lead para a gaveta (campos do formulário já sem documentos/contatos; telefone mascarado)
-- e estado da conversa (de quem foi a última mensagem).
alter table public.crm_leads add column if not exists commercial jsonb not null default '[]'::jsonb;
alter table public.crm_leads add column if not exists phone_masked text;
alter table public.crm_conversations add column if not exists last_message_direction text;
alter table public.crm_conversations add column if not exists last_inbound_at timestamptz;
alter table public.crm_conversations add column if not exists last_outbound_at timestamptz;
