/**
 * Leitura de Product Ads para o Agente de Publicidade (somente leitura).
 *
 * Regras desta camada:
 * - nunca escreve no Mercado Livre nem no banco;
 * - nunca devolve lista vazia calada: se o ML falhou ou os números não fecham, devolve aviso/erro;
 * - por padrão só aceita janela FECHADA (termina em ontem, fuso de São Paulo), porque o dia de hoje
 *   ainda está andando e o Mercado Ads só atualiza às 10h.
 */
import crypto from "crypto";
import type { MLAd, MLCampaign } from "./mlMetricsService";

export const AGENT_KEY_MIN_LENGTH = 32;
export const MAX_WINDOW_DAYS = 90;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export type KeyCheck = "ok" | "not_configured" | "invalid";

/** Compara a chave enviada com a configurada, em tempo constante. Sem chave configurada, nada passa. */
export function checkAgentKey(provided: unknown, configured: string | undefined): KeyCheck {
    const key = (configured || "").trim();
    if (key.length < AGENT_KEY_MIN_LENGTH) return "not_configured";
    if (typeof provided !== "string" || !provided) return "invalid";
    const a = crypto.createHash("sha256").update(provided).digest();
    const b = crypto.createHash("sha256").update(key).digest();
    return crypto.timingSafeEqual(a, b) ? "ok" : "invalid";
}

export function isUuid(value: unknown): value is string {
    return typeof value === "string" && UUID.test(value);
}

/** Data de hoje em São Paulo (YYYY-MM-DD). */
export function saoPauloToday(now: Date = new Date()): string {
    return now.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
}

export function addDays(date: string, days: number): string {
    const d = new Date(`${date}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
}

export type WindowCheck = { ok: true; closed: boolean; days: number } | { ok: false; error: string };

export function validateWindow(dateFrom: unknown, dateTo: unknown, opts: { allowPartial?: boolean; now?: Date } = {}): WindowCheck {
    if (typeof dateFrom !== "string" || typeof dateTo !== "string" || !DATE.test(dateFrom) || !DATE.test(dateTo)) {
        return { ok: false, error: "date_from e date_to são obrigatórios no formato YYYY-MM-DD." };
    }
    const start = new Date(`${dateFrom}T00:00:00Z`);
    const end = new Date(`${dateTo}T00:00:00Z`);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start.toISOString().slice(0, 10) !== dateFrom || end.toISOString().slice(0, 10) !== dateTo) {
        return { ok: false, error: "Data inválida." };
    }
    if (start > end) return { ok: false, error: "date_from não pode ser depois de date_to." };
    const days = Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1;
    if (days > MAX_WINDOW_DAYS) return { ok: false, error: `A janela máxima é de ${MAX_WINDOW_DAYS} dias.` };
    const yesterday = addDays(saoPauloToday(opts.now), -1);
    const closed = dateTo <= yesterday;
    if (!closed && !opts.allowPartial) {
        return { ok: false, error: `A janela precisa terminar em ${yesterday} (dia fechado) ou antes. Use allow_partial=true para incluir hoje.` };
    }
    return { ok: true, closed, days };
}

export interface AgentAdMetrics {
    impressions: number;
    clicks: number;
    cost: number;
    cpc: number;
    units: number;
    revenue: number;
    roas: number;
    acos: number;
    tacos: number;
    cvr: number;
}

export interface AgentAd {
    item_id: string;
    mlb_id: string | null;
    ad_group_id: string;
    title: string;
    status: string;
    campaign_id: string;
    campaign_name: string;
    metrics: AgentAdMetrics;
}

export interface AgentCampaign {
    id: string;
    name: string;
    status: string;
    strategy: string | null;
    roas_target: number | null;
    budget: number | null;
    metrics: AgentAdMetrics;
}

const n = (v: unknown): number => {
    const x = Number(v);
    return Number.isFinite(x) ? x : 0;
};
const r2 = (v: number): number => Math.round(v * 100) / 100;

export function toAgentMetrics(raw: any): AgentAdMetrics {
    const clicks = n(raw?.clicks);
    const cost = n(raw?.cost);
    const revenue = n(raw?.total_amount);
    return {
        impressions: n(raw?.prints),
        clicks,
        cost: r2(cost),
        cpc: clicks > 0 ? r2(cost / clicks) : 0,
        units: n(raw?.units_quantity),
        revenue: r2(revenue),
        roas: cost > 0 ? r2(revenue / cost) : 0,
        acos: revenue > 0 ? r2((cost / revenue) * 100) : 0,
        tacos: n(raw?.tacos),
        cvr: clicks > 0 ? r2((n(raw?.units_quantity) / clicks) * 100) : 0,
    };
}

export interface Totals { cost: number; revenue: number; units: number; clicks: number; impressions: number }

export function sumTotals(items: Array<{ metrics: AgentAdMetrics }>): Totals {
    const t = items.reduce((acc, it) => ({
        cost: acc.cost + it.metrics.cost,
        revenue: acc.revenue + it.metrics.revenue,
        units: acc.units + it.metrics.units,
        clicks: acc.clicks + it.metrics.clicks,
        impressions: acc.impressions + it.metrics.impressions,
    }), { cost: 0, revenue: 0, units: 0, clicks: 0, impressions: 0 });
    return { ...t, cost: r2(t.cost), revenue: r2(t.revenue) };
}

export const MAX_CAMPAIGNS = 25;
export const DEFAULT_DEADLINE_MS = 25_000;

export class SnapshotTimeoutError extends Error {
    constructor(message: string) { super(message); this.name = "SnapshotTimeoutError"; }
}

/** Corrida contra o relógio: o axios do painel não tem timeout, então uma chamada pendurada travaria a rota. */
export function withDeadline<T>(promise: Promise<T>, ms: number): Promise<T> {
    if (ms <= 0) return Promise.reject(new SnapshotTimeoutError("Tempo esgotado."));
    let timer: NodeJS.Timeout;
    const timeout = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new SnapshotTimeoutError("Tempo esgotado.")), ms); });
    return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

export interface SnapshotDeps {
    /** Prazo total da leitura, em ms (padrão 25 s). */
    deadlineMs?: number;
    /** Pausa entre leituras por campanha, em ms (padrão 400). */
    campaignDelayMs?: number;
    getCampaigns: () => Promise<MLCampaign[]>;
    /** Sem campaignId: só anúncios ativos. Com campaignId: ativos e pausados da campanha. */
    getAds: (campaignId?: string) => Promise<MLAd[]>;
    sleep?: (ms: number) => Promise<void>;
}

export interface SnapshotResult {
    campaigns: AgentCampaign[];
    ads: AgentAd[];
    totals: { ads: Totals; campaigns: Totals };
    warnings: string[];
    complete: boolean;
}

export class SnapshotIncompleteError extends Error {
    constructor(message: string) { super(message); this.name = "SnapshotIncompleteError"; }
}

const mlbOf = (id: string): string | null => (/^MLB\d+$/i.test(id) ? id.toUpperCase() : null);

/**
 * Junta campanhas e anúncios. O painel antigo engole erro e devolve [] — aqui isso vira erro explícito.
 */
export async function collectAdsSnapshot(deps: SnapshotDeps): Promise<SnapshotResult> {
    const sleep = deps.sleep ?? ((ms: number) => new Promise<void>(r => setTimeout(r, ms)));
    const warnings: string[] = [];
    const startedAt = Date.now();
    const deadline = deps.deadlineMs ?? DEFAULT_DEADLINE_MS;
    const remaining = () => deadline - (Date.now() - startedAt);
    let truncated = false;

    const rawCampaigns = await withDeadline(deps.getCampaigns(), remaining());
    const campaigns: AgentCampaign[] = rawCampaigns.map(c => ({
        id: String(c.id),
        name: String(c.name || ""),
        status: String(c.status || ""),
        strategy: c.strategy ?? null,
        roas_target: c.roas_target ?? null,
        budget: c.budget ?? null,
        metrics: toAgentMetrics(c.metrics),
    }));
    const campaignName = new Map(campaigns.map(c => [c.id, c.name]));
    const campaignsTotals = sumTotals(campaigns);

    // 1) Lista geral (ativos). 2) Por campanha (ativos e pausados). O por-campanha tem prioridade.
    const byAdGroup = new Map<string, AgentAd>();
    const put = (ad: MLAd) => {
        const itemId = String(ad.item_id || ad.ad_group_external_id || ad.id);
        const row: AgentAd = {
            item_id: itemId,
            mlb_id: mlbOf(itemId),
            ad_group_id: String(ad.ad_group_id || ad.id),
            title: String(ad.title || ""),
            status: String(ad.status || ""),
            campaign_id: String(ad.campaign_id || ""),
            campaign_name: campaignName.get(String(ad.campaign_id || "")) || "",
            metrics: toAgentMetrics(ad.metrics),
        };
        byAdGroup.set(row.ad_group_id, row);
    };

    (await withDeadline(deps.getAds(), remaining())).forEach(put);

    const perCampaignCount = new Map<string, number>();
    // Leitura por campanha só onde houve gasto na janela (traz anúncios pausados que gastaram).
    const withSpend = campaigns.filter(c => c.metrics.cost > 0);
    if (withSpend.length > MAX_CAMPAIGNS) {
        truncated = true;
        warnings.push(`A conta tem ${withSpend.length} campanhas com gasto; só as ${MAX_CAMPAIGNS} primeiras foram lidas por campanha.`);
    }
    for (const campaign of withSpend.slice(0, MAX_CAMPAIGNS)) {
        if (remaining() < 1_000) {
            truncated = true;
            warnings.push("Leitura interrompida por tempo: nem todas as campanhas foram lidas por campanha. Repita a chamada.");
            break;
        }
        await sleep(deps.campaignDelayMs ?? 400);
        try {
            const ads = await withDeadline(deps.getAds(campaign.id), remaining());
            perCampaignCount.set(campaign.id, ads.length);
            ads.forEach(put);
        } catch (error) {
            if (!(error instanceof SnapshotTimeoutError)) throw error;
            truncated = true;
            warnings.push("Leitura interrompida por tempo: nem todas as campanhas foram lidas por campanha. Repita a chamada.");
            break;
        }
    }

    const ads = [...byAdGroup.values()].sort((a, b) => b.metrics.cost - a.metrics.cost);
    const adsTotals = sumTotals(ads);

    // Falha calada: a campanha gastou, mas o ML não devolveu anúncio nenhum.
    if (campaignsTotals.cost > 0 && ads.length === 0) {
        throw new SnapshotIncompleteError("O Mercado Livre devolveu campanhas com gasto, mas nenhum anúncio (provável limite de chamadas ou erro). Tente de novo mais tarde.");
    }
    for (const c of campaigns) {
        if (perCampaignCount.has(c.id) && c.metrics.cost > 0 && perCampaignCount.get(c.id) === 0) {
            warnings.push(`Campanha "${c.name}" (${c.id}) tem gasto de R$ ${c.metrics.cost} mas nenhum anúncio voltou na leitura por campanha.`);
        }
    }

    const pct = (a: number, b: number) => (b > 0 ? r2(((a - b) / b) * 100) : 0);
    const costGap = pct(adsTotals.cost, campaignsTotals.cost);
    const revenueGap = pct(adsTotals.revenue, campaignsTotals.revenue);
    if (Math.abs(costGap) > 2 || Math.abs(revenueGap) > 2) {
        warnings.push(`Soma dos anúncios difere do total das campanhas: investimento ${costGap}% e receita ${revenueGap}%. Confira contra o Mercado Ads antes de decidir por campanha.`);
    }
    warnings.push("Anúncios desativados no Mercado Ads que ainda gastaram no período podem não aparecer aqui.");

    return {
        campaigns,
        ads,
        totals: { ads: adsTotals, campaigns: campaignsTotals },
        warnings,
        complete: !truncated && !warnings.some(w => w.startsWith("Campanha ")),
    };
}
