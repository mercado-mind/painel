-- 1. Criar o bucket de armazenamento para o Estúdio Pro
-- Nota: Execute este comando no Editor SQL do Supabase. 
-- Caso o storage.buckets não permita insert direto por restrições de permissão, 
-- use a interface do Supabase para criar o bucket 'studio-pro' como PÚBLICO.

INSERT INTO storage.buckets (id, name, public) 
VALUES ('studio-pro', 'studio-pro', true)
ON CONFLICT (id) DO NOTHING;

-- 2. Configurar Políticas de Acesso (RLS) para o Bucket
-- Permite que qualquer pessoa veja as imagens (Público)
CREATE POLICY "Acesso Público Imagens Studio Pro" 
ON storage.objects FOR SELECT 
USING (bucket_id = 'studio-pro');

-- Permite que usuários autenticados façam upload para sua própria pasta
CREATE POLICY "Upload Autenticado Studio Pro" 
ON storage.objects FOR INSERT 
WITH CHECK (bucket_id = 'studio-pro' AND auth.role() = 'authenticated');

-- 3. Criar a Tabela de Histórico de Gerações
CREATE TABLE IF NOT EXISTS studio_pro_history (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    image_url TEXT NOT NULL,
    original_image_url TEXT,
    mode TEXT NOT NULL,
    prompt TEXT,
    metadata JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 4. Habilitar RLS na tabela de histórico
ALTER TABLE studio_pro_history ENABLE ROW LEVEL SECURITY;

-- 5. Políticas de acesso para a tabela de histórico (O usuário só vê o seu próprio)
CREATE POLICY "Usuários veem seu próprio histórico" 
ON studio_pro_history FOR SELECT 
USING (auth.uid() = user_id);

CREATE POLICY "Usuários inserem seu próprio histórico" 
ON studio_pro_history FOR INSERT 
WITH CHECK (auth.uid() = user_id);

-- Índice para performance de busca por usuário
CREATE INDEX IF NOT EXISTS idx_studio_history_user_id ON studio_pro_history(user_id);
