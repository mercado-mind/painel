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

CREATE INDEX IF NOT EXISTS idx_item_pricing_clickup_task_id ON item_pricing(clickup_task_id);

-- Habilitar RLS (Row Level Security) é uma boa prática
ALTER TABLE item_pricing ENABLE ROW LEVEL SECURITY;

-- Política para permitir leitura pública (ajuste conforme necessidade de segurança)
CREATE POLICY "Allow public read access" ON item_pricing FOR SELECT USING (true);

-- Política para permitir inserção via service role (que a Edge Function vai usar)
CREATE POLICY "Allow service role insert" ON item_pricing FOR INSERT WITH CHECK (true);
