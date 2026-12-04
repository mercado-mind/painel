/**
 * Leitura de Product Ads para o Agente de Publicidade (somente leitura).
 *
 * Regras desta camada:
 * - nunca escreve no Mercado Livre nem no banco;
 * - nunca devolve lista vazia calada: se o ML falhou ou os números não fecham, devolve aviso/erro;
 * - por padrão só aceita janela FECHADA (termina em ontem, fuso de São Paulo), porque o dia de hoje
 *   ainda está andando e o Mercado Ads só atualiza às 10h.
 */
import type { MLAd, MLCampaign } from "./mlMetricsService";

export const MAX_WINDOW_DAYS = 90;

/** Data de hoje em São Paulo (YYYY-MM-DD). */
export function saoPauloToday(now: Date = new Date()): string {
    return now.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
}

export function addDays(date: string, days: number): string {
    const d = new Date(`${date}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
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
    /** false = a leitura geral já traz todos os status (ativos, pausados, em espera): não lê campanha por campanha. Padrão true. */
    perCampaign?: boolean;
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
    coverage: { cost_pct: number; revenue_pct: number };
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
    if (deps.perCampaign !== false && withSpend.length > MAX_CAMPAIGNS) {
        truncated = true;
        warnings.push(`A conta tem ${withSpend.length} campanhas com gasto; só as ${MAX_CAMPAIGNS} primeiras foram lidas por campanha.`);
    }
    for (const campaign of (deps.perCampaign === false ? [] : withSpend.slice(0, MAX_CAMPAIGNS))) {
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
    const adsByCampaign = new Map<string, number>();
    for (const a of ads) adsByCampaign.set(a.campaign_id, (adsByCampaign.get(a.campaign_id) || 0) + 1);
    for (const c of campaigns) {
        if (c.metrics.cost > 0 && !adsByCampaign.get(c.id)) {
            warnings.push(`Campanha "${c.name}" (${c.id}) gastou R$ ${c.metrics.cost} na janela, mas nenhum anúncio dela voltou (anúncios movidos de campanha ou removidos).`);
        }
    }

    const pct = (a: number, b: number) => (b > 0 ? r2(((a - b) / b) * 100) : 0);
    const costGap = pct(adsTotals.cost, campaignsTotals.cost);
    const revenueGap = pct(adsTotals.revenue, campaignsTotals.revenue);
    if (Math.abs(costGap) > 2 || Math.abs(revenueGap) > 2) {
        warnings.push(`Soma dos anúncios difere do total das campanhas: investimento ${costGap}% e receita ${revenueGap}%. O total por campanha é o que fecha com a conta; a diferença costuma ser de anúncios removidos ou movidos de campanha.`);
    }

    return {
        campaigns,
        ads,
        totals: { ads: adsTotals, campaigns: campaignsTotals },
        // Quanto do total das campanhas está explicado pelos anúncios listados (100 = fecha).
        coverage: {
            cost_pct: campaignsTotals.cost > 0 ? r2((adsTotals.cost / campaignsTotals.cost) * 100) : 100,
            revenue_pct: campaignsTotals.revenue > 0 ? r2((adsTotals.revenue / campaignsTotals.revenue) * 100) : 100,
        },
        warnings,
        // "completo" = a leitura terminou. Diferença entre anúncios e campanhas é dado (coverage + avisos), não falha de coleta.
        complete: !truncated,
    };
}
