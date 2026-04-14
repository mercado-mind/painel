-- Migração para centralizar o Token Global do Mindx no banco do Painel

-- 1. Função para atualizar o timestamp (se não existir)
CREATE OR REPLACE FUNCTION update_ml_global_token_timestamp()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 2. Tabela de Token Global (apenas uma linha com ID=1)
CREATE TABLE IF NOT EXISTS public.ml_global_token (
  id integer NOT NULL DEFAULT 1,
  access_token text NOT NULL,
  refresh_token text NOT NULL,
  token_type text NULL DEFAULT 'Bearer'::text,
  expires_in integer NOT NULL,
  expires_at timestamp with time zone NOT NULL,
  scope text NULL,
  user_ml_id bigint NULL,
  last_refreshed_at timestamp with time zone NULL DEFAULT now(),
  created_at timestamp with time zone NULL DEFAULT now(),
  updated_at timestamp with time zone NULL DEFAULT now(),
  CONSTRAINT ml_global_token_pkey PRIMARY KEY (id),
  CONSTRAINT single_token_only CHECK (id = 1)
);

-- 3. Índice para performance
CREATE INDEX IF NOT EXISTS idx_ml_global_token_expires_at ON public.ml_global_token USING btree (expires_at);

-- 4. Trigger para atualização automática de updated_at
DROP TRIGGER IF EXISTS trigger_update_ml_global_token_timestamp ON ml_global_token;
CREATE TRIGGER trigger_update_ml_global_token_timestamp 
BEFORE UPDATE ON ml_global_token 
FOR EACH ROW
EXECUTE FUNCTION update_ml_global_token_timestamp();

-- 5. Inserir linha base se não existir (placeholder)
INSERT INTO ml_global_token (id, access_token, refresh_token, expires_in, expires_at)
VALUES (1, 'PENDENTE', 'PENDENTE', 0, now())
ON CONFLICT (id) DO NOTHING;
