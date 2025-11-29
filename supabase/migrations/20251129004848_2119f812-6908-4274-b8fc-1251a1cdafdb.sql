-- Remove políticas antigas se existirem
DROP POLICY IF EXISTS "Allow public read access" ON item_pricing_pesquisa;
DROP POLICY IF EXISTS "Allow service role insert" ON item_pricing_pesquisa;

-- Garante que RLS está habilitado
ALTER TABLE item_pricing_pesquisa ENABLE ROW LEVEL SECURITY;

-- Cria novas políticas com nomes em português
CREATE POLICY "Permitir insercao publica" ON item_pricing_pesquisa 
  FOR INSERT 
  WITH CHECK (true);

CREATE POLICY "Permitir leitura publica" ON item_pricing_pesquisa 
  FOR SELECT 
  USING (true);