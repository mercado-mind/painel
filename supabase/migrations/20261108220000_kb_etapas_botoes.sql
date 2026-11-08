-- Botões editáveis de cada etapa do onboarding (texto do botão principal, botão de apoio com arquivo ou link,
-- e na planilha de custo: aceitar arquivo, link e "envio depois").
alter table public.kb_onboarding_steps
    add column if not exists settings jsonb not null default '{}'::jsonb;
