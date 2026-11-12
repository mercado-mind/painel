-- Aba Etapas (onboarding do cliente): toda etapa, inclusive as 3 fixas, pode ser inativada ou excluída.
-- Inativa: some do link do cliente e da contagem, volta com "Ativar". Excluída (fixa): some de vez (a linha
-- fica marcada para o painel não recriar a etapa fixa com o texto padrão). Etapas extras continuam sendo apagadas.
alter table public.kb_onboarding_steps add column if not exists active boolean not null default true;
alter table public.kb_onboarding_steps add column if not exists deleted_at timestamptz;
