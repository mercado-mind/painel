/**
 * Cache incremental por dia: decide quais dias ainda precisam ir à API.
 * Política (Pedro, 28/10): primeira consulta busca e grava; as seguintes leem do banco.
 *  - Hoje: rebusca se a última leitura tem mais de 15 min (dados mudando).
 *  - Meta, últimos 7 dias: rebusca uma vez por dia (a Meta ainda ajusta resultados).
 *  - CRM e Instagram, ontem: rebusca uma vez por dia.
 *  - Dias mais antigos: definitivos (só o botão "Atualizar" rebusca).
 */
export type CoverageSource = "crm_leads" | "meta_insights" | "instagram_media";

export const TODAY_TTL_MS = 15 * 60_000;
export const SETTLE_DAYS: Record<CoverageSource, number> = { meta_insights: 7, crm_leads: 1, instagram_media: 1 };

export function addDays(day: string, days: number): string {
    const d = new Date(`${day}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
}

export function daysBetween(since: string, until: string): string[] {
    const out: string[] = [];
    for (let d = since; d <= until; d = addDays(d, 1)) out.push(d);
    return out;
}

/** Dia em São Paulo para um instante. */
export function saoPauloDay(ms: number): string {
    return new Date(ms - 3 * 3_600_000).toISOString().slice(0, 10);
}

/** O dia precisa ser buscado de novo? */
export function isStale(source: CoverageSource, day: string, fetchedAt: string | null | undefined, nowMs: number): boolean {
    if (!fetchedAt) return true;
    const fetched = Date.parse(fetchedAt);
    if (!Number.isFinite(fetched)) return true;
    const today = saoPauloDay(nowMs);
    if (day >= today) return nowMs - fetched > TODAY_TTL_MS;
    // Dia ainda "assentando": basta uma leitura feita hoje (SP).
    if (day >= addDays(today, -SETTLE_DAYS[source])) return saoPauloDay(fetched) < today;
    // Dia definitivo: só precisa ter sido lido depois de terminar.
    return saoPauloDay(fetched) <= day;
}

/** Junta os dias que faltam em intervalos contínuos (menos chamadas à API). */
export function missingRanges(source: CoverageSource, since: string, until: string, coverage: Map<string, string>, nowMs: number, force = false): Array<{ since: string; until: string }> {
    const ranges: Array<{ since: string; until: string }> = [];
    for (const day of daysBetween(since, until)) {
        if (!force && !isStale(source, day, coverage.get(day), nowMs)) continue;
        const last = ranges[ranges.length - 1];
        if (last && addDays(last.until, 1) === day) last.until = day;
        else ranges.push({ since: day, until: day });
    }
    return ranges;
}

/** Faixas de faturamento normalizadas e em ordem (Pedro, 28/10). */
export const REVENUE_BUCKETS = ["Não fatura", "Até 10k", "10–30k", "30–50k", "50–100k", "100k+", "Não informado"] as const;
export type RevenueBucket = (typeof REVENUE_BUCKETS)[number];

export function normalizeRevenue(label: string | null | undefined): RevenueBucket {
    const text = String(label || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
    if (!text || text === "nao informado") return "Não informado";
    if (/nao fatur|ainda nao|^nao$|^zero|^0\b|sem fatur/.test(text)) return "Não fatura";
    const thousands = /\d\s*(mil|k)\b/.test(text);
    const numbers = [...text.replace(/\./g, "").matchAll(/(\d+(?:,\d+)?)\s*(mil|k)?/g)]
        .map((m) => { const n = Number(m[1].replace(",", ".")); return m[2] || (thousands && n < 1000) ? n * 1000 : n; })
        .filter((n) => n > 0);
    if (!numbers.length) return "Não informado";
    const low = Math.min(...numbers);
    const isUpTo = /^ate\b|menos de/.test(text);
    const value = isUpTo ? 0 : low;
    if (isUpTo && Math.max(...numbers) <= 10_000) return "Até 10k";
    if (value < 10_000) return "Até 10k";
    if (value < 30_000) return "10–30k";
    if (value < 50_000) return "30–50k";
    if (value < 100_000) return "50–100k";
    return "100k+";
}
