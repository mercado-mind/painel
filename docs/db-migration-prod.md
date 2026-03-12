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
ADD COLUMN IF NOT EXISTS is_robot_active boolean DEFAULT true,
ADD COLUMN IF NOT EXISTS sync_status text DEFAULT 'idle',
ADD COLUMN IF NOT EXISTS sync_progress numeric DEFAULT 0;

-- Adicionar Custo Extra individual por item
ALTER TABLE public.item_pricing 
ADD COLUMN IF NOT EXISTS extra_cost numeric DEFAULT 0;

-- Comentários para documentação (opcional)
COMMENT ON COLUMN ml_tokens.health_threshold IS 'Limite de Saúde (0-100) para o Robô gerar alertas de qualidade';
COMMENT ON COLUMN ml_tokens.experience_threshold IS 'Limite de Experiência de Compra (0-100) para o Robô gerar alertas';
COMMENT ON COLUMN ml_tokens.low_stock_threshold IS 'Quantidade mínima de estoque (unidades) para exibir alerta no painel';
COMMENT ON COLUMN ml_tokens.is_robot_active IS 'Chave mestre para o robô processar ou ignorar esta conta';
COMMENT ON COLUMN ml_tokens.sync_status IS 'Estado da sincronização: idle, syncing, completed, error';
COMMENT ON COLUMN ml_tokens.sync_progress IS 'Progresso de 0 a 100 da sincronização total';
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
    owner_id uuid NOT NULL,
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

---

## 4. Cache Local de Anúncios e Promoções (`ml_listings`)
Nova tabela essencial para remover a lentidão extrema do front-end. Ela substituirá o GET direto na API do Mercado Livre durante o carregamento da tela de Anúncios e Promoções, fornecendo os dados a partir de um cache espelhado no banco.

```sql
create table public.ml_listings (
  id uuid not null default gen_random_uuid (),
  owner_id uuid not null,
  item_id text not null,
  title text null,
  price numeric null,
  available_quantity integer null,
  status text null,
  permalink text null,
  thumbnail text null,
  catalog_listing boolean default false,
  sku text null,
  date_created timestamp with time zone null,
  last_synced_at timestamp with time zone default now(),
  
  constraint ml_listings_pkey primary key (id),
  constraint ml_listings_item_owner_unique unique (item_id, owner_id)
);

-- Habilitar RLS e Permissões Básicas
alter table public.ml_listings enable row level security;

create policy "Users can view their own listings cache"
  on public.ml_listings for select
  using (auth.uid() = owner_id);

create policy "Users can update their own listings cache"
  on public.ml_listings for update
  using (auth.uid() = owner_id);

create policy "Users can insert their own listings cache"
  on public.ml_listings for insert
  with check (auth.uid() = owner_id);
  
create policy "Users can delete their own listings cache"
  on public.ml_listings for delete
  using (auth.uid() = owner_id);
```

```sql
-- Adiciona campos de cache para evitar chamadas redundantes à API do ML
ALTER TABLE public.item_pricing 
ADD COLUMN IF NOT EXISTS category_id text,
ADD COLUMN IF NOT EXISTS listing_type_id text,
ADD COLUMN IF NOT EXISTS title text;
```

---

## 6. Estrutura do Painel Admin (Avisos e Logs do Sistema)
Novas tabelas para comunicação direta com os usuários e monitoramento técnico do backend/robô.

```sql
-- 1. Tabela para avisos/comunicações do sistema
CREATE TABLE IF NOT EXISTS public.system_announcements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    target_role TEXT NOT NULL DEFAULT 'all', -- 'all', 'cliente', 'funcionario'
    exclude_saas BOOLEAN DEFAULT false,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()),
    expires_at TIMESTAMP WITH TIME ZONE,
    created_by UUID REFERENCES auth.users(id)
);

-- 2. Tabela para logs técnicos do backend/robô
CREATE TABLE IF NOT EXISTS public.system_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    level TEXT NOT NULL, -- 'info', 'warning', 'error', 'critical'
    message TEXT NOT NULL,
    stack_trace TEXT,
    context JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now())
);

-- Habilitar RLS
ALTER TABLE public.system_announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.system_logs ENABLE ROW LEVEL SECURITY;

-- Políticas de Privacidade
CREATE POLICY "Qualquer usuario autenticado pode ver avisos" ON public.system_announcements
    FOR SELECT USING (auth.role() = 'authenticated');

CREATE POLICY "Apenas admins podem gerenciar avisos" ON public.system_announcements
    FOR ALL USING (
        EXISTS ( SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role = 'admin' )
    );

CREATE POLICY "Apenas admins podem gerenciar logs do sistema" ON public.system_logs
    FOR ALL USING (
        EXISTS ( SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role = 'admin' )
    );
```