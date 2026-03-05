-- 1. Criar o Tipo (Enum) para os níveis de plano
-- Isso garante integridade nos nomes dos planos
CREATE TYPE public.subscription_tier AS ENUM ('free', 'basic', 'full');

-- 2. Criar o Tipo (Enum) para os status da assinatura
CREATE TYPE public.subscription_status AS ENUM ('active', 'past_due', 'canceled', 'trialing');

-- 3. Criar a tabela de assinaturas (subscriptions)
-- Esta tabela liga o usuário ao plano e aos dados do Asaas futuramente
CREATE TABLE public.subscriptions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
    tier subscription_tier NOT NULL DEFAULT 'free',
    status subscription_status NOT NULL DEFAULT 'active',
    
    -- Campos para integração com Asaas
    asaas_customer_id TEXT, -- ID do cliente no Asaas
    asaas_subscription_id TEXT, -- ID da assinatura recorrente
    
    -- Controle de tempo
    current_period_end TIMESTAMP WITH TIME ZONE, -- Data da próxima cobrança / fim do acesso
    
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    
    -- Um usuário só pode ter uma assinatura ativa por vez
    UNIQUE(user_id)
);

-- 4. Habilitar RLS (Row Level Security) para segurança
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;

-- 5. Criar política de visualização (O usuário pode ver sua própria assinatura)
CREATE POLICY "Usuários podem ver sua própria assinatura"
ON public.subscriptions
FOR SELECT
TO authenticated
USING (auth.uid() = user_id);

-- 6. Função helper para o Backend/Frontend verificar o plano rapidamente
CREATE OR REPLACE FUNCTION public.get_user_tier(_user_id UUID)
RETURNS subscription_tier
LANGUAGE SQL STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT tier FROM public.subscriptions WHERE user_id = _user_id LIMIT 1;
$$;

-- 7. (Opcional) Trigger para atualizar o campo updated_at automaticamente
CREATE TRIGGER update_subscriptions_updated_at
BEFORE UPDATE ON public.subscriptions
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();

-- 8. Migrar usuários atuais para o plano 'full' (conforme sua solicitação)
-- Isso garante que ninguém perca acesso no momento da alteração
INSERT INTO public.subscriptions (user_id, tier, status)
SELECT DISTINCT user_id, 'full'::subscription_tier, 'active'::subscription_status
FROM public.user_roles;
