# 🗄️ Guia de Migração para Produção - Banco de Dados

Este documento contém todos os comandos SQL necessários para replicar as alterações feitas no banco de dados de desenvolvimento (`homologacao`) para o banco de dados de produção.

> [!IMPORTANT]
> Execute estes comandos no Editor SQL do seu painel Supabase de Produção.

---

## 1. Configurações por Conta (`ml_tokens`)
Adicionamos colunas para controlar a sensibilidade do robô e permitir ativar/desativar o processamento por conta.

```sql
-- Adicionar campos de controle e sensibilidade na tabela de tokens
ALTER TABLE public.ml_tokens 
ADD COLUMN IF NOT EXISTS health_threshold numeric DEFAULT 60,
ADD COLUMN IF NOT EXISTS experience_threshold numeric DEFAULT 100,
ADD COLUMN IF NOT EXISTS low_stock_threshold numeric DEFAULT 5,
ADD COLUMN IF NOT EXISTS is_robot_active boolean DEFAULT true;

-- Adicionar Custo Extra individual por item
ALTER TABLE public.item_pricing 
ADD COLUMN IF NOT EXISTS extra_cost numeric DEFAULT 0;

-- Comentários para documentação (opcional)
COMMENT ON COLUMN ml_tokens.health_threshold IS 'Limite de Saúde (0-100) para o Robô gerar alertas de qualidade';
COMMENT ON COLUMN ml_tokens.experience_threshold IS 'Limite de Experiência de Compra (0-100) para o Robô gerar alertas';
COMMENT ON COLUMN ml_tokens.low_stock_threshold IS 'Quantidade mínima de estoque (unidades) para exibir alerta no painel';
COMMENT ON COLUMN ml_tokens.is_robot_active IS 'Chave mestre para o robô processar ou ignorar esta conta';
COMMENT ON COLUMN item_pricing.extra_cost IS 'Custo extra fixo (R$) somado ao custo do item durante a precificação individual';
```

---

## 2. Cache de Saúde e Performance (`ml_item_health_cache`)
Esta tabela é essencial para evitar o *Rate Limit* do Mercado Livre, armazenando os scores de qualidade e reputação do item.

```sql
-- Criar a tabela de cache
CREATE TABLE IF NOT EXISTS public.ml_item_health_cache (
    id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
    item_id text NOT NULL,
    owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    health_score numeric DEFAULT 0,
    health_level text,
    health_pending_titles text[],
    experience_color text,
    experience_value numeric DEFAULT 0,
    experience_summary text,
    last_updated timestamp with time zone DEFAULT now(),
    
    -- Restrição única para permitir o UPSERT (item + dono)
    CONSTRAINT unique_item_owner UNIQUE (item_id, owner_id)
);

-- Habilitar RLS (Row Level Security)
ALTER TABLE public.ml_item_health_cache ENABLE ROW LEVEL SECURITY;

-- Criar política de leitura para o dono
CREATE POLICY "Users can view their own item health cache" 
ON public.ml_item_health_cache 
FOR SELECT 
USING (auth.uid() = owner_id);
```

---

## 3. Índice de Performance (Opcional mas recomendado)
Para garantir que as buscas de cache continuem rápidas mesmo com milhares de anúncios.

---

## 5. Índice de Performance (Opcional mas recomendado)
Para garantir que as buscas de cache continuem rápidas mesmo com milhares de anúncios.

```sql
CREATE INDEX IF NOT EXISTS idx_ml_health_cache_owner_item ON public.ml_item_health_cache (owner_id, item_id);
CREATE INDEX IF NOT EXISTS idx_ml_robot_alerts_unread ON public.ml_robot_alerts (owner_id, is_read);
```

```sql
-- Adiciona campos de cache para evitar chamadas redundantes à API do ML
ALTER TABLE public.item_pricing 
ADD COLUMN IF NOT EXISTS category_id text,
ADD COLUMN IF NOT EXISTS listing_type_id text,
ADD COLUMN IF NOT EXISTS title text;
```