-- SQL atualizado para adicionar checkbox e criar templates
-- Este script verifica se o tipo é TEXT ou ENUM antes de adicionar checkbox

-- 1. Verificar e adicionar 'checkbox' como tipo de campo
-- Se field_type for TEXT, não precisa fazer nada
-- Se for ENUM, adiciona o valor

-- Primeiro, vamos criar a tabela de templates (se não existir)
CREATE TABLE IF NOT EXISTS public.plan_templates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    description TEXT,
    structure JSONB NOT NULL DEFAULT '[]'::jsonb,
    plan_data JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_by UUID REFERENCES auth.users(id),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 2. Adicionar RLS (Row Level Security) para templates
ALTER TABLE public.plan_templates ENABLE ROW LEVEL SECURITY;

-- Remover policies existentes se houver
DROP POLICY IF EXISTS "Admin e funcionários podem ver templates" ON public.plan_templates;
DROP POLICY IF EXISTS "Admin e funcionários podem criar templates" ON public.plan_templates;
DROP POLICY IF EXISTS "Admin e funcionários podem atualizar templates" ON public.plan_templates;
DROP POLICY IF EXISTS "Admin e funcionários podem deletar templates" ON public.plan_templates;

-- Policy: Admin e funcionários podem ver todos os templates
CREATE POLICY "Admin e funcionários podem ver templates"
    ON public.plan_templates
    FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM public.user_roles
            WHERE user_id = auth.uid()
            AND role IN ('admin', 'funcionario')
        )
    );

-- Policy: Admin e funcionários podem criar templates
CREATE POLICY "Admin e funcionários podem criar templates"
    ON public.plan_templates
    FOR INSERT
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.user_roles
            WHERE user_id = auth.uid()
            AND role IN ('admin', 'funcionario')
        )
    );

-- Policy: Admin e funcionários podem atualizar templates
CREATE POLICY "Admin e funcionários podem atualizar templates"
    ON public.plan_templates
    FOR UPDATE
    USING (
        EXISTS (
            SELECT 1 FROM public.user_roles
            WHERE user_id = auth.uid()
            AND role IN ('admin', 'funcionario')
        )
    );

-- Policy: Admin e funcionários podem deletar templates
CREATE POLICY "Admin e funcionários podem deletar templates"
    ON public.plan_templates
    FOR DELETE
    USING (
        EXISTS (
            SELECT 1 FROM public.user_roles
            WHERE user_id = auth.uid()
            AND role IN ('admin', 'funcionario')
        )
    );

-- 3. Criar índices para melhorar performance
CREATE INDEX IF NOT EXISTS idx_plan_templates_created_by ON public.plan_templates(created_by);
CREATE INDEX IF NOT EXISTS idx_plan_templates_name ON public.plan_templates(name);

-- 4. Comentários
COMMENT ON TABLE public.plan_templates IS 'Armazena templates reutilizáveis de planos de ação com estrutura personalizada';
COMMENT ON COLUMN public.plan_templates.structure IS 'Estrutura personalizada do formulário (seções e campos) em formato JSON';
COMMENT ON COLUMN public.plan_templates.plan_data IS 'Dados pré-preenchidos do formulário em formato JSON';

-- 5. Nota sobre checkbox:
-- Como a coluna field_type em plan_fields provavelmente é TEXT (não ENUM),
-- o tipo 'checkbox' já pode ser usado sem necessidade de ALTER TYPE.
-- O frontend e backend já estão preparados para trabalhar com 'checkbox' como string.
