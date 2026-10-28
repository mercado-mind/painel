-- Chave do telefone (só dígitos, sem 55 e sem o 9 extra) para ligar conversa ↔ lead quando a API não traz o ID do lead.
alter table public.crm_leads add column if not exists phone_key text;
create index if not exists crm_leads_phone_key_idx on public.crm_leads(phone_key);
