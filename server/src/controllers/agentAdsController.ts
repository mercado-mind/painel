import { NextFunction, Request, Response } from "express";
import rateLimit from "express-rate-limit";
import { MLTokenService } from "../services/mlTokenService";
import { MLMetricsService } from "../services/mlMetricsService";
import {
    SnapshotIncompleteError,
    SnapshotTimeoutError,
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
 * SOMENTE LEITURA no Mercado Livre (só GET) e só SELECT na rota. Efeitos colaterais do painel por baixo,
 * os mesmos das telas: renovação do token quando vence (update em ml_tokens, com trava no Redis) e
 * gravação de logs de observabilidade (system_logs) a cada chamada externa.
 */

/** Limite por conta (depois da chave): cada leitura custa ~60 chamadas ao ML. */
export const agentOwnerLimiter = rateLimit({
    windowMs: 60_000,
    max: 3,
    keyGenerator: (req: any) => `agent-owner:${String(req.query?.owner_id || "none")}`,
    message: { error: "Muitas leituras desta conta. Aguarde 1 minuto." },
    standardHeaders: true,
    legacyHeaders: false,
    validate: { default: false },
});

/** Limite global do agente (todas as contas). */
export const agentGlobalLimiter = rateLimit({
    windowMs: 60_000,
    max: 10,
    keyGenerator: () => "agent-global",
    message: { error: "Muitas leituras do agente. Aguarde 1 minuto." },
    standardHeaders: true,
    legacyHeaders: false,
    validate: { default: false },
});

/** Uma leitura por conta ao mesmo tempo (nesta instância). */
const inFlight = new Set<string>();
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

    if (inFlight.has(owner_id)) return res.status(429).json({ error: "Já há uma leitura desta conta em andamento." });
    inFlight.add(owner_id);
    const startedAt = Date.now();
    let status = 200;
    try {
        // userId só é usado quando não há owner; aqui o owner é sempre explícito.
        const { accessToken, mlUserId } = await MLTokenService.getValidAccessToken("agent-readonly", owner_id);

        const snapshot = await collectAdsSnapshot({
            getCampaigns: () => MLMetricsService.getCampaigns(accessToken, dateFrom, dateTo),
            getAds: (campaignId?: string) => MLMetricsService.getAdsMetricsExtended(accessToken, owner_id, dateFrom, dateTo, campaignId),
        });

        res.setHeader("Cache-Control", "no-store");
        return res.json({
            meta: {
                generated_at: new Date().toISOString(),
                owner_id,
                ml_user_id: mlUserId ?? null,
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
        if (error instanceof SnapshotTimeoutError) { status = 504; return res.status(504).json({ error: "Tempo esgotado ao ler o Mercado Livre. Tente de novo (uma conta por vez)." }); }
        if (error instanceof SnapshotIncompleteError) { status = 502; return res.status(502).json({ error: error.message }); }
        const message = String(error?.message || "");
        console.error("[AGENT-ADS] falha:", message);
        if (/desconectada/i.test(message)) { status = 409; return res.status(409).json({ error: "Integração do Mercado Livre desconectada para esta conta." }); }
        if (/Nenhuma conta/i.test(message)) { status = 409; return res.status(409).json({ error: "Nenhuma conta do Mercado Livre vinculada a este owner_id." }); }
        status = 502;
        return res.status(502).json({ error: "Falha ao ler anúncios do Mercado Livre." });
    } finally {
        inFlight.delete(owner_id);
        // Trilha de acesso (sem a chave): quem leu qual conta, quando e com que resultado.
        console.log(`[AGENT-ADS] acesso owner=${owner_id} janela=${dateFrom}..${dateTo} status=${status} ms=${Date.now() - startedAt} ip=${req.ip}`);
    }
}
