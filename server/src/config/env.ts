import dotenv from "dotenv";
import path from "path";

// Padrão de prioridade: .env.local (root) > .env (root) > .env (server)
const rootPath = path.join(__dirname, "../../../");

// 1. Primeiro carrega o .env da própria API (se existir na pasta server/)
dotenv.config();

// 2. Carrega o .env da raiz, permitindo override
dotenv.config({ path: path.join(rootPath, ".env"), override: true });

// 3. Por fim carrega o .env.local da raiz (desenvolvimento), com maior prioridade
dotenv.config({ path: path.join(rootPath, ".env.local"), override: true });

console.log("[ENV] Configurações carregadas.");
console.log("[ENV] SUPABASE_URL:", process.env.SUPABASE_URL);
console.log("[ENV] PROJETO:", process.env.SUPABASE_URL?.includes("xixiq") ? "DESENVOLVIMENTO (xixiq)" : "PRODUÇÃO (dhgvs)");
