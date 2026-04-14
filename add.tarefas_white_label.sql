CREATE TABLE IF NOT EXISTS public.tarefas_white_label (
    id uuid NOT NULL DEFAULT gen_random_uuid(),
    created_at timestamptz NOT NULL DEFAULT now(),
    title text NOT NULL,
    description text NULL,
    status text NOT NULL DEFAULT 'pendente'::text,
    priority text NOT NULL DEFAULT 'media'::text,
    client_id uuid NOT NULL REFERENCES auth.users(id),
    aluno_id uuid NOT NULL REFERENCES auth.users(id),
    due_date timestamptz NULL,
    custom_fields jsonb NULL,
    CONSTRAINT tarefas_white_label_pkey PRIMARY KEY (id)
);

-- Habilitar RLS (Segurança de Linha)
ALTER TABLE public.tarefas_white_label ENABLE ROW LEVEL SECURITY;

-- Políticas de Acesso
CREATE POLICY "Clientes podem ver e criar suas próprias tarefas"
ON public.tarefas_white_label FOR ALL TO authenticated
USING (auth.uid() = client_id) WITH CHECK (auth.uid() = client_id);

CREATE POLICY "Alunos podem ver tarefas vinculadas a eles"
ON public.tarefas_white_label FOR ALL TO authenticated
USING (auth.uid() = aluno_id) WITH CHECK (auth.uid() = aluno_id);
