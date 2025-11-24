-- Adicionar colunas de controle de limites e plano na tabela ml_tokens
ALTER TABLE ml_tokens 
ADD COLUMN IF NOT EXISTS reunioes integer DEFAULT 0,
ADD COLUMN IF NOT EXISTS anuncios integer DEFAULT 0,
ADD COLUMN IF NOT EXISTS pesquisa_mercado integer DEFAULT 0,
ADD COLUMN IF NOT EXISTS plano text DEFAULT 'Mind Start';

-- Adicionar comentários para documentação
COMMENT ON COLUMN ml_tokens.reunioes IS 'Quantidade de reuniões disponíveis para o cliente';
COMMENT ON COLUMN ml_tokens.anuncios IS 'Quantidade de anúncios disponíveis para o cliente';
COMMENT ON COLUMN ml_tokens.pesquisa_mercado IS 'Quantidade de pesquisas de mercado disponíveis para o cliente';
COMMENT ON COLUMN ml_tokens.plano IS 'Plano escolhido: Mind Start, Mind Grow ou Mind Scale';