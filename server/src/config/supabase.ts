import "./env";
import * as SupabaseLib from "@supabase/supabase-js";
const { createClient } = SupabaseLib;

const supabaseUrl = process.env.SUPABASE_URL || "";
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";

const supabaseAnonKey = process.env.SUPABASE_ANON_KEY || "";

if (!supabaseUrl || !supabaseKey) {
    console.warn("⚠️  Aviso: SUPABASE_URL ou SUPABASE_SERVICE_ROLE_KEY não definidos no .env");
}

if (!supabaseAnonKey) {
    console.warn("⚠️  Aviso: SUPABASE_ANON_KEY não definido no .env");
}

// Diagnóstico seguro do ambiente: registra apenas o identificador público do projeto,
// nunca as chaves usadas na conexão.
try {
    const projectRef = new URL(supabaseUrl).hostname.split(".")[0] || "desconhecido";
    console.log(`[SupabaseConfig] Project ref: ${projectRef}`);
} catch {
    console.warn("[SupabaseConfig] SUPABASE_URL inválida");
}

// Cliente Admin (Service Role) - Para operações de banco sem RLS
export const supabase = createClient(supabaseUrl, supabaseKey);

// Cliente Anon (Public) - Para login e operações públicas
// Workers internos nÃ£o precisam da chave anÃ´nima. Evita que o SDK encerre o
// processo durante o carregamento deste mÃ³dulo quando ela nÃ£o estiver presente.
export const supabaseAnon = supabaseAnonKey
    ? createClient(supabaseUrl, supabaseAnonKey)
    : undefined;

// Auth no Express deve ser stateless: um cliente novo por requisição evita
// compartilhar sessão, refresh token e locks internos entre usuários.
export const createSupabaseAuthClient = () => {
    if (!supabaseAnonKey) {
        throw new Error("SUPABASE_ANON_KEY nÃ£o definida para operaÃ§Ãµes de autenticaÃ§Ã£o");
    }

    return createClient(supabaseUrl, supabaseAnonKey, {
        auth: {
            persistSession: false,
            autoRefreshToken: false,
            detectSessionInUrl: false,
        },
    });
};
