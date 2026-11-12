/**
 * Robô: quando um lote de performance não pôde rodar agora, ele volta para a fila mais tarde
 * SEM gastar tentativa (Pedro, 04/11/2026: "pode ir consumindo aos poucos, roda de madrugada").
 * - Cliente ocupado (outro processo do mesmo cliente com a trava) → tenta de novo em ~2 min.
 * - Limite global de chamadas ao Mercado Livre esgotado/indisponível → tenta de novo em ~5 min.
 * Só até o lote ter 6 horas de vida; depois disso conta como falha normal (aparece no log).
 */
export const ROBOT_REQUEUE = { busyDelayMs: 2 * 60_000, gatewayDelayMs: 5 * 60_000, maxAgeMs: 6 * 3_600_000, jitterMs: 30_000 };

export function robotRequeueDelay(error: any, jobCreatedAt: number, now = Date.now(), random = Math.random): number | null {
    if (!Number.isFinite(jobCreatedAt) || now - jobCreatedAt > ROBOT_REQUEUE.maxAgeMs) return null;
    const message = String(error?.message || "");
    const jitter = Math.round(random() * ROBOT_REQUEUE.jitterMs);
    if (/ocupado; retry via BullMQ/i.test(message)) return ROBOT_REQUEUE.busyDelayMs + jitter;
    if (error?.code === "ML_GATEWAY_WAIT_TIMEOUT" || error?.code === "ML_GATEWAY_UNAVAILABLE" || /Orçamento global do Mercado Livre/i.test(message)) {
        return ROBOT_REQUEUE.gatewayDelayMs + jitter;
    }
    return null;
}

/** O robô só roda para clientes de serviço da Mercado Mind (Pedro, 11/11/2026): planos Gestão e Publicidade. */
export const isRobotPlan = (plano: unknown) => ["gestão", "gestao", "publicidade"].includes(String(plano || "").trim().toLowerCase());
