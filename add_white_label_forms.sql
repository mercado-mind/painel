-- 1. Criação da tabela
CREATE TABLE IF NOT EXISTS public.white_label_forms (
    id uuid NOT NULL DEFAULT gen_random_uuid(),
    created_at timestamptz NOT NULL DEFAULT now(),
    aluno_id uuid NOT NULL REFERENCES auth.users(id),
    title text NOT NULL,
    description text NULL,
    fields jsonb NOT NULL DEFAULT '[]'::jsonb,
    CONSTRAINT white_label_forms_pkey PRIMARY KEY (id)
);

-- 2. Habilita segurança
ALTER TABLE public.white_label_forms ENABLE ROW LEVEL SECURITY;

-- 3. Limpa políticas para evitar erro de duplicidade
DROP POLICY IF EXISTS "Alunos podem gerenciar seus próprios forms" ON public.white_label_forms;
DROP POLICY IF EXISTS "Clientes podem ver forms de seus alunos" ON public.white_label_forms;

-- 4. Criação das políticas com correção de tipo (::uuid)
CREATE POLICY "Alunos podem gerenciar seus próprios forms"
ON public.white_label_forms FOR ALL TO authenticated
USING (auth.uid() = aluno_id) WITH CHECK (auth.uid() = aluno_id);

CREATE POLICY "Clientes podem ver forms de seus alunos"
ON public.white_label_forms FOR SELECT TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.user_roles ur
        WHERE ur.user_id = auth.uid()
        AND (
            -- Convertendo link_owner_id de TEXT para UUID para comparar corretamente
            (ur.linked_owner_id::uuid = public.white_label_forms.aluno_id)
            OR 
            (ur.role::text = 'admin')
        )
    )
);
