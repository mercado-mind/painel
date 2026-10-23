/**
 * Identifica o projeto Supabase do processo (produção x desenvolvimento).
 * Usado pelo log "[ENV] PROJETO" e por rotinas que só podem agir em produção.
 *
 * Fontes, em ordem: o ref no SUPABASE_URL; se a URL não tiver o ref (domínio
 * customizado/pooler), o claim "ref" do JWT da chave do Supabase do próprio
 * processo (lido em memória, nunca impresso).
 */
export const PRODUCTION_SUPABASE_REF = "dhgvskszxuhtbjldbkel";
export const DEVELOPMENT_SUPABASE_REF = "xixiqxoxrhgmwarczrfb";

export type SupabaseProject = "production" | "development" | "test" | "unknown";

function jwtRef(token: string | undefined): string | null {
    const parts = String(token || "").trim().split(".");
    if (parts.length !== 3) return null;
    try {
        const payload = JSON.parse(Buffer.from(parts[1].replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"));
        return typeof payload?.ref === "string" ? payload.ref : null;
    } catch {
        return null;
    }
}

export function detectSupabaseProject(env: Record<string, string | undefined> = process.env): SupabaseProject {
    const url = String(env.SUPABASE_URL || "");
    const refs = [
        url,
        jwtRef(env.SUPABASE_SERVICE_ROLE_KEY) || "",
        jwtRef(env.SUPABASE_ANON_KEY) || "",
    ];
    if (refs.some((value) => value.includes(DEVELOPMENT_SUPABASE_REF))) return "development";
    if (refs.some((value) => value.includes(PRODUCTION_SUPABASE_REF))) return "production";
    if (env.NODE_ENV === "test") return "test";
    return "unknown";
}

export function supabaseProjectLabel(env: Record<string, string | undefined> = process.env): string {
    switch (detectSupabaseProject(env)) {
        case "development": return "DESENVOLVIMENTO (xixiq)";
        case "production": return "PRODUÇÃO (dhgvs)";
        case "test": return "TESTE (sem projeto remoto)";
        default: return "DESCONHECIDO (verifique SUPABASE_URL)";
    }
}
