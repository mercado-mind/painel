import dotenv from "dotenv";
import path from "path";

// Padrão de prioridade: .env.local (root) > .env (root) > .env (server)
const rootPath = path.join(__dirname, "../../../");

// 1. Primeiro carrega o .env da própria API (se existir na pasta server/)
dotenv.config();

// 2. Carrega o .env da raiz, permitindo override
dotenv.config({ path: path.join(rootPath, ".env") });

// 3. Por fim carrega o .env.local da raiz (desenvolvimento), com maior prioridade
dotenv.config({ path: path.join(rootPath, ".env.local") });

console.log("[ENV] Configurações carregadas.");
console.log("[ENV] SUPABASE_URL:", process.env.SUPABASE_URL);

const supabaseUrl = process.env.SUPABASE_URL || "";
const projectLabel = supabaseUrl.includes("xixiqxoxrhgmwarczrfb")
    ? "DESENVOLVIMENTO (xixiq)"
    : supabaseUrl.includes("dhgvskszxuhtbjldbkel")
        ? "PRODUÇÃO (dhgvs)"
        : process.env.NODE_ENV === "test"
            ? "TESTE (sem projeto remoto)"
            : "DESCONHECIDO (verifique SUPABASE_URL)";

console.log("[ENV] PROJETO:", projectLabel);
