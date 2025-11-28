-- Criar tabela para armazenar pesquisas de mercado
CREATE TABLE public.market_research (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  clickup_task_id TEXT NOT NULL UNIQUE,
  query TEXT NOT NULL,
  url TEXT NOT NULL,
  timestamp TIMESTAMP WITH TIME ZONE NOT NULL,
  specialist_review TEXT,
  research_data JSONB NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Habilitar RLS
ALTER TABLE public.market_research ENABLE ROW LEVEL SECURITY;

-- Políticas de acesso
CREATE POLICY "Admin pode ver todas pesquisas"
  ON public.market_research
  FOR SELECT
  USING (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Funcionario pode ver todas pesquisas"
  ON public.market_research
  FOR SELECT
  USING (has_role(auth.uid(), 'funcionario'::app_role));

CREATE POLICY "Service role pode gerenciar pesquisas"
  ON public.market_research
  FOR ALL
  USING (true)
  WITH CHECK (true);

-- Trigger para atualizar updated_at
CREATE TRIGGER update_market_research_updated_at
  BEFORE UPDATE ON public.market_research
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();