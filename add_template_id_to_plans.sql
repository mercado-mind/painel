-- SQL para adicionar referência de template aos planos

-- 1. Adicionar coluna template_id à tabela plans_action
ALTER TABLE public.plans_action 
ADD COLUMN IF NOT EXISTS template_id UUID REFERENCES public.plan_templates(id) ON DELETE SET NULL;

-- 2. Criar índice para melhorar performance
CREATE INDEX IF NOT EXISTS idx_plans_action_template_id ON public.plans_action(template_id);

-- 3. Comentário explicativo
COMMENT ON COLUMN public.plans_action.template_id IS 'Referência ao template usado para criar este plano';
