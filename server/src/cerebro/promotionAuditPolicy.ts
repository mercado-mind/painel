/**
 * Regras puras da auditoria noturna de promoções do CÉREBRO.
 * Mantidas sem I/O para serem testáveis e revisadas isoladamente.
 */

export const CEREBRO_TIMEZONE = 'America/Sao_Paulo';

export const auditLimits = {
    windowStartHour: Number(process.env.CEREBRO_PROMO_WINDOW_START_HOUR ?? 22),
    windowEndHour: Number(process.env.CEREBRO_PROMO_WINDOW_END_HOUR ?? 5),
    /** Pausa ao redor do robô (06:00 UTC) e da reconciliação ClickUp (06:35 UTC). */
    robotPauseStartMinute: 3 * 60,
    robotPauseEndMinute: 3 * 60 + 50,
    minIntervalMs: Number(process.env.CEREBRO_PROMO_MIN_INTERVAL_MS ?? 1_000),
    nightlyCallBudget: Number(process.env.CEREBRO_PROMO_NIGHTLY_BUDGET ?? 20_000),
    maxRateLimitedRatio: 0.01,
    maxAvgGatewayWaitMs: 30_000,
    protectionPauseMs: 15 * 60_000,
    maxPausesPerNight: 3,
    checkpointEvery: 20,
};

/** Minutos desde 00:00 no fuso de São Paulo. */
export function localMinutes(date: Date): number {
    const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: CEREBRO_TIMEZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(date);
    const hour = Number(parts.find((p) => p.type === 'hour')?.value || 0);
    const minute = Number(parts.find((p) => p.type === 'minute')?.value || 0);
    return hour * 60 + minute;
}

export type WindowState = { open: boolean; reason?: 'fora_da_janela' | 'pausa_robo'; retryInMs: number };

/** A janela vai de 22:00 a 05:00, com pausa de 03:00 a 03:50 para o robô. */
export function windowState(date: Date, limits = auditLimits): WindowState {
    const now = localMinutes(date);
    const start = limits.windowStartHour * 60;
    const end = limits.windowEndHour * 60;
    const inWindow = start > end ? (now >= start || now < end) : (now >= start && now < end);
    const minutesUntil = (target: number) => ((target - now + 24 * 60) % (24 * 60)) || 24 * 60;

    if (!inWindow) return { open: false, reason: 'fora_da_janela', retryInMs: minutesUntil(start) * 60_000 };
    if (now >= limits.robotPauseStartMinute && now < limits.robotPauseEndMinute) {
        return { open: false, reason: 'pausa_robo', retryInMs: minutesUntil(limits.robotPauseEndMinute) * 60_000 };
    }
    return { open: true, retryInMs: 0 };
}

/** Milissegundos até a próxima abertura da janela (22:00). */
export function msUntilNextWindow(date: Date, limits = auditLimits): number {
    const now = localMinutes(date);
    const start = limits.windowStartHour * 60;
    return (((start - now + 24 * 60) % (24 * 60)) || 24 * 60) * 60_000;
}

/** Chave da "noite" de trabalho: a noite que começa às 22:00 do dia D pertence a D. */
export function nightKey(date: Date): string {
    const shifted = new Date(date.getTime() - 12 * 60 * 60_000);
    return new Intl.DateTimeFormat('en-CA', { timeZone: CEREBRO_TIMEZONE }).format(shifted);
}

export type ProtectionSample = { calls: number; rateLimited: number; gatewayWaitMsTotal: number };

/** Decide se a proteção automática deve pausar o job. */
export function shouldPause(sample: ProtectionSample, limits = auditLimits): string | null {
    if (sample.calls < 20) return null;
    if (sample.rateLimited / sample.calls > limits.maxRateLimitedRatio) return 'excesso_429';
    if (sample.gatewayWaitMsTotal / sample.calls > limits.maxAvgGatewayWaitMs) return 'gateway_lento';
    return null;
}

export type MLItemPromotion = { id?: string; type?: string; status?: string; price?: number; original_price?: number };
export type AuditStatus = 'sem_promocao' | 'participando' | 'candidato' | 'pendente';

/** Classifica a resposta de GET /seller-promotions/items/{id}. */
export function classifyPromotions(promotions: MLItemPromotion[]): AuditStatus {
    const statuses = new Set(promotions.map((p) => String(p.status || '').toLowerCase()));
    if (statuses.has('started') || statuses.has('active')) return 'participando';
    if (statuses.has('pending') || statuses.has('programmed')) return 'pendente';
    if (statuses.has('candidate')) return 'candidato';
    return 'sem_promocao';
}

export const NO_PROMOTION_SIGNAL = 'Participe de uma promoção';

export function hasNoPromotionSignal(pendingTitles: unknown): boolean {
    const titles = Array.isArray(pendingTitles) ? pendingTitles : [];
    return titles.some((title) => String(title || '').includes(NO_PROMOTION_SIGNAL));
}
