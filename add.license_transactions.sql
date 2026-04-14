CREATE TABLE IF NOT EXISTS public.license_transactions (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL,
  amount int NOT NULL, -- Quantas licenças comprou (ex: +1, +5)
  transaction_id text, -- ID da transação na plataforma de pagamento
  created_at timestamp with time zone DEFAULT now(),
  
  CONSTRAINT license_transactions_pkey PRIMARY KEY (id),
  CONSTRAINT fk_owner_transaction FOREIGN KEY (owner_id) REFERENCES auth.users (id) ON DELETE CASCADE
);

-- Habilitar RLS
ALTER TABLE public.license_transactions ENABLE ROW LEVEL SECURITY;




