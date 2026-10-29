/**
 * Autentique (API v2, GraphQL): situação de assinatura dos documentos.
 * Somente leitura. Sem AUTENTIQUE_API_TOKEN → "não conectado".
 * Docs: https://docs.autentique.com.br/api — endpoint POST https://api.autentique.com.br/v2/graphql,
 * Bearer token, limite de 60 requisições/min.
 */
import axios from "axios";
import type { SignatureStatus } from "./contractsRules";

const ENDPOINT = "https://api.autentique.com.br/v2/graphql";
const CACHE_MS = 5 * 60_000;
let cache: { at: number; documents: AutentiqueDocument[] } | null = null;

export interface AutentiqueSigner { name: string | null; email: string | null; signed: boolean; rejected: boolean; viewed: boolean }
export interface AutentiqueDocument { id: string; name: string; createdAt: string | null; signers: AutentiqueSigner[]; status: SignatureStatus }

// Campos conforme o schema público v2 (documents → data → signatures). Conferir no Altair ao conectar.
const QUERY = `query Docs($limit: Int!, $page: Int!) {
  documents(limit: $limit, page: $page) {
    total
    data { id name created_at signatures { name email action { name } viewed { created_at } signed { created_at } rejected { created_at } } }
  }
}`;

export function documentStatus(signers: AutentiqueSigner[]): SignatureStatus {
    if (signers.some((s) => s.rejected)) return "recusado";
    if (signers.length && signers.every((s) => s.signed)) return "assinado";
    return "aguardando";
}

export class AutentiqueService {
    static connected() {
        return Boolean(process.env.AUTENTIQUE_API_TOKEN?.trim());
    }

    static async documents(): Promise<AutentiqueDocument[]> {
        if (!this.connected()) return [];
        if (cache && Date.now() - cache.at < CACHE_MS) return cache.documents;
        const token = process.env.AUTENTIQUE_API_TOKEN!.trim();
        const documents: AutentiqueDocument[] = [];
        for (let page = 1; page <= 10; page += 1) {
            const response = await axios.post(ENDPOINT, { query: QUERY, variables: { limit: 60, page } }, { headers: { Authorization: `Bearer ${token}` }, timeout: 15_000 });
            if (response.data?.errors?.length) throw new Error(`Autentique: ${response.data.errors[0]?.message || "erro"}`);
            const data = response.data?.data?.documents?.data || [];
            for (const doc of data) {
                const signers: AutentiqueSigner[] = (doc.signatures || [])
                    .filter((s: any) => String(s?.action?.name || "SIGN").toUpperCase() !== "NONE")
                    .map((s: any) => ({ name: s.name || null, email: s.email || null, signed: Boolean(s.signed), rejected: Boolean(s.rejected), viewed: Boolean(s.viewed) }));
                documents.push({ id: String(doc.id), name: String(doc.name || ""), createdAt: doc.created_at || null, signers, status: documentStatus(signers) });
            }
            if (data.length < 60) break;
        }
        cache = { at: Date.now(), documents };
        return documents;
    }
}
