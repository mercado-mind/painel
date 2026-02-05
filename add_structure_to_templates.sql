-- SQL para adicionar campo de estrutura aos templates

-- 1. Adicionar coluna 'structure' à tabela plan_templates
ALTER TABLE public.plan_templates 
ADD COLUMN IF NOT EXISTS structure JSONB NOT NULL DEFAULT '[]'::jsonb;

-- 2. Comentário explicativo
COMMENT ON COLUMN public.plan_templates.structure IS 'Estrutura personalizada do formulário (seções e campos) em formato JSON';

-- Exemplo de estrutura:
-- [
--   {
--     "id": "uuid",
--     "title": "Objetivos",
--     "display_order": 1,
--     "fields": [
--       {
--         "id": "uuid",
--         "label": "Meta do Mês",
--         "field_type": "text",
--         "options": [],
--         "display_order": 1,
--         "is_required": false,
--         "placeholder": ""
--       }
--     ]
--   }
-- ]
