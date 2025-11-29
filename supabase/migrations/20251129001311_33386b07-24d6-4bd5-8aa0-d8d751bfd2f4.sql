-- Criar tabela item_pricing_pesquisa
CREATE TABLE IF NOT EXISTS item_pricing_pesquisa (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  clickup_task_id TEXT NOT NULL,
  mlb TEXT,
  title TEXT,
  url TEXT,
  images JSONB,
  input_data JSONB,
  fees_data JSONB,
  shipping_data JSONB,
  result_data JSONB,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Criar índice para melhor performance de busca
CREATE INDEX IF NOT EXISTS idx_item_pricing_pesquisa_clickup_task_id 
ON item_pricing_pesquisa(clickup_task_id);

-- Habilitar RLS
ALTER TABLE item_pricing_pesquisa ENABLE ROW LEVEL SECURITY;

-- Política para permitir leitura pública
CREATE POLICY "Allow public read access" 
ON item_pricing_pesquisa 
FOR SELECT 
USING (true);

-- Política para permitir inserção via service role
CREATE POLICY "Allow service role insert" 
ON item_pricing_pesquisa 
FOR INSERT 
WITH CHECK (true);