CREATE TABLE IF NOT EXISTS public.white_label_licenses (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL, -- ID do Aluno White Label
  total_slots int NOT NULL DEFAULT 0, -- Total de licenças compradas
  used_slots int NOT NULL DEFAULT 0, -- Total de licenças em uso (clientes ativos)
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  
  CONSTRAINT white_label_licenses_pkey PRIMARY KEY (id),
  CONSTRAINT white_label_licenses_owner_unique UNIQUE (owner_id),
  CONSTRAINT fk_owner FOREIGN KEY (owner_id) REFERENCES auth.users (id) ON DELETE CASCADE
);

-- Habilitar RLS (opcional, mas recomendado)
ALTER TABLE public.white_label_licenses ENABLE ROW LEVEL SECURITY;

