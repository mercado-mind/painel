-- Adiciona políticas públicas para a tabela market_research
-- RLS já está habilitado, então só precisamos adicionar as novas políticas

CREATE POLICY "Permitir insercao publica market_research" ON market_research 
  FOR INSERT 
  WITH CHECK (true);

CREATE POLICY "Permitir leitura publica market_research" ON market_research 
  FOR SELECT 
  USING (true);