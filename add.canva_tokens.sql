-- Tabela para armazenar tokens do Canva
CREATE TABLE canva_tokens (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    access_token TEXT NOT NULL,
    refresh_token TEXT NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    scopes TEXT[],
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT unique_canva_owner UNIQUE (owner_id)
);

-- Tabela para armazenar estados de autenticação (PKCE)
CREATE TABLE canva_auth_attempts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    state TEXT UNIQUE NOT NULL,
    code_verifier TEXT NOT NULL,
    owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Habilitar RLS (Opcional, mas recomendado se for acessar via client)
ALTER TABLE canva_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE canva_auth_attempts ENABLE ROW LEVEL SECURITY;
