export type GatewayLane = { priority: string; name: string; rank: number };

/**
 * Promove gradualmente uma requisição que está aguardando, evitando starvation.
 * P1 continua sendo a faixa reservada para operações críticas: as demais faixas
 * podem envelhecer até P2 interativa (rank 1), mas nunca ultrapassam P1.
 */
export function effectiveGatewayRank(
    originalRank: number,
    waitedMs: number,
    agingIntervalMs: number,
): number {
    if (originalRank <= 0) return 0;
    if (!Number.isFinite(agingIntervalMs) || agingIntervalMs <= 0) return originalRank;

    const promotions = Math.floor(Math.max(0, waitedMs) / agingIntervalMs);
    return Math.max(1, originalRank - promotions);
}

/** Uma promoção cede a próxima vaga a uma requisição nativa da faixa alcançada. */
export function shouldYieldPromotedTurn(
    promoted: boolean,
    promotedTurnBlocked: boolean,
    nativeLanePending: boolean,
): boolean {
    return promoted && promotedTurnBlocked && nativeLanePending;
}
