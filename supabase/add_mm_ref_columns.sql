-- Adiciona a coluna mm_ref na tabela de pesquisa de mercado
ALTER TABLE market_research ADD COLUMN IF NOT EXISTS mm_ref TEXT;
CREATE INDEX IF NOT EXISTS idx_market_research_mm_ref ON market_research(mm_ref);

-- Adiciona a coluna mm_ref na tabela de precificação
ALTER TABLE item_pricing_pesquisa ADD COLUMN IF NOT EXISTS mm_ref TEXT;
CREATE INDEX IF NOT EXISTS idx_item_pricing_pesquisa_mm_ref ON item_pricing_pesquisa(mm_ref);
