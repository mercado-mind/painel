-- Etapas do onboarding do cliente (link do formulário), cadastradas na Base de Conhecimento › aba Etapas.
-- As 3 fixas (ml, colaborador, custo) têm ação própria no link e não podem ser excluídas; as "extra" o cliente marca "Já fiz".
create table if not exists public.kb_onboarding_steps (
    id uuid primary key default gen_random_uuid(),
    kind text not null default 'extra' check (kind in ('ml', 'colaborador', 'custo', 'extra')),
    title text not null,
    description text not null default '',
    steps jsonb not null default '[]'::jsonb,
    video_url text,
    position integer not null default 0,
    updated_by_name text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);
create unique index if not exists kb_onboarding_steps_fixed_uniq on public.kb_onboarding_steps (kind) where kind <> 'extra';
alter table public.kb_onboarding_steps enable row level security;
revoke all on table public.kb_onboarding_steps from anon, authenticated;

insert into public.kb_onboarding_steps (kind, title, description, steps, position) values
('ml', 'Conectar o Mercado Livre', 'Liga a sua conta ao painel para acompanharmos vendas, anúncios e estoque.',
 '["Toque no botão abaixo.", "Entre na conta do Mercado Livre da sua loja (a conta principal, não a de um colaborador).", "Autorize a Mercado Mind. Você volta para cá sozinho.", "Toque em Sincronizar meus anúncios. A sincronização roda sozinha e você já segue para a próxima etapa."]'::jsonb, 1),
('colaborador', 'Liberar acesso de colaborador', 'Convide o nosso time como colaborador na sua conta do Mercado Livre.',
 '["No Mercado Livre, abra Minha conta › Configurações › Colaboradores.", "Toque em Convidar colaborador e use o e-mail que o nosso time passou no WhatsApp.", "Marque todas as permissões e envie.", "Volte aqui e toque em Já enviei o convite."]'::jsonb, 2),
('custo', 'Enviar a planilha de custo', 'O custo de cada produto, para calcularmos a margem real.',
 '["Baixe o modelo abaixo (ou use a sua planilha).", "Preencha uma linha por produto, com SKU e custo.", "Envie o arquivo aqui ou cole o link do Google Planilhas."]'::jsonb, 3)
on conflict do nothing;
