import { NextFunction, Request, Response } from "express";
import { MLTokenService } from "../services/mlTokenService";
import { MLMetricsService } from "../services/mlMetricsService";
import {
    SnapshotIncompleteError,
    checkAgentKey,
    collectAdsSnapshot,
    isUuid,
    validateWindow,
} from "../services/agentAdsSnapshot";

/**
 * Leitura de anúncios para o Agente de Publicidade.
 * GET /api/ml/agent/ads?owner_id=<uuid>&date_from=YYYY-MM-DD&date_to=YYYY-MM-DD[&allow_partial=true]
 * Header: x-agent-key (variável AGENT_READ_KEY, mínimo 32 caracteres; sem ela a rota responde 503).
 *
 * SOMENTE LEITURA: só GET no Mercado Livre e só SELECT no banco. Não renova nem grava nada além do que
 * o MLTokenService já faz sozinho quando o token vence (mesmo caminho das telas do painel).
 */
export function agentKeyAuth(req: Request, res: Response, next: NextFunction) {
    const check = checkAgentKey(req.header("x-agent-key"), process.env.AGENT_READ_KEY);
    if (check === "not_configured") return res.status(503).json({ error: "Leitura do agente não configurada neste ambiente." });
    if (check !== "ok") return res.status(401).json({ error: "Unauthorized" });
    return next();
}

export async function getAgentAds(req: Request, res: Response) {
    const { owner_id, date_from, date_to, allow_partial } = req.query;

    if (!isUuid(owner_id)) return res.status(400).json({ error: "owner_id inválido (use o UUID exato da conta)." });
    const window = validateWindow(date_from, date_to, { allowPartial: String(allow_partial) === "true" });
    if ("error" in window) return res.status(400).json({ error: window.error });

    const dateFrom = String(date_from);
    const dateTo = String(date_to);

    try {
        // userId só é usado quando não há owner; aqui o owner é sempre explícito.
        const { accessToken } = await MLTokenService.getValidAccessToken("agent-readonly", owner_id);

        const snapshot = await collectAdsSnapshot({
            getCampaigns: () => MLMetricsService.getCampaigns(accessToken, dateFrom, dateTo),
            getAds: (campaignId?: string) => MLMetricsService.getAdsMetricsExtended(accessToken, owner_id, dateFrom, dateTo, campaignId),
        });

        res.setHeader("Cache-Control", "no-store");
        return res.json({
            meta: {
                generated_at: new Date().toISOString(),
                owner_id,
                window: { date_from: dateFrom, date_to: dateTo, days: window.days, closed_day: window.closed },
                source: "mercado-livre-product-ads",
                complete: snapshot.complete,
                warnings: snapshot.warnings,
            },
            totals: snapshot.totals,
            campaigns: snapshot.campaigns,
            ads: snapshot.ads,
        });
    } catch (error: any) {
        if (error instanceof SnapshotIncompleteError) return res.status(502).json({ error: error.message });
        const message = String(error?.message || "");
        console.error("[AGENT-ADS] falha:", message);
        if (/desconectada|Nenhuma conta/i.test(message)) return res.status(409).json({ error: message });
        return res.status(502).json({ error: "Falha ao ler anúncios do Mercado Livre." });
    }
}
