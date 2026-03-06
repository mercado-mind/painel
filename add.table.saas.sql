-- ============================================================
-- ESTRUTURA DE ASSINATURAS - MERCADO MIND SaaS
-- ============================================================
-- Tiers:
--   'free'  = Cadastro gratuito (com limitações de visualização)
--   'pro'   = Plano pago SaaS (acesso completo ao painel, sem gestão)
--   'full'  = Clientes da gestão (acesso total, incluindo Plano de Ação e Tarefas)
-- ============================================================

-- 1. Enum dos planos
CREATE TYPE public.subscription_tier AS ENUM ('free', 'pro', 'full');

-- 2. Enum dos status de assinatura
CREATE TYPE public.subscription_status AS ENUM ('active', 'past_due', 'canceled', 'trialing');

-- 3. Tabela de assinaturas
CREATE TABLE public.subscriptions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
    tier subscription_tier NOT NULL DEFAULT 'free',
    status subscription_status NOT NULL DEFAULT 'active',

    -- Integração com Asaas (pagamento)
    asaas_customer_id TEXT,
    asaas_subscription_id TEXT,

    -- Controle de período
    current_period_end TIMESTAMP WITH TIME ZONE,

    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),

    UNIQUE(user_id)
);

-- 4. RLS
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;

-- 5. Política: usuário vê sua própria assinatura
CREATE POLICY "Usuários podem ver sua própria assinatura"
ON public.subscriptions
FOR SELECT
TO authenticated
USING (auth.uid() = user_id);

-- 6. Política: admins podem gerenciar todas as assinaturas
CREATE POLICY "Admins podem gerenciar assinaturas"
ON public.subscriptions
FOR ALL
TO authenticated
USING (public.has_role(auth.uid(), 'admin'))
WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- 7. Política: service_role pode gerenciar (para Webhooks do Asaas)
CREATE POLICY "Service role acesso total"
ON public.subscriptions
FOR ALL
TO service_role
USING (true)
WITH CHECK (true);

-- 8. Função helper para verificar tier do usuário
CREATE OR REPLACE FUNCTION public.get_user_tier(_user_id UUID)
RETURNS subscription_tier
LANGUAGE SQL STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT tier FROM public.subscriptions
  WHERE user_id = _user_id AND status = 'active'
  LIMIT 1;
$$;

-- 9. Trigger para updated_at automático
CREATE TRIGGER update_subscriptions_updated_at
BEFORE UPDATE ON public.subscriptions
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();

-- 10. Migrar usuários atuais da gestão para 'full'
INSERT INTO public.subscriptions (user_id, tier, status)
SELECT DISTINCT user_id, 'full'::subscription_tier, 'active'::subscription_status
FROM public.user_roles
WHERE role = 'cliente';
