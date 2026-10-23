/**
 * Limitador compartilhado (Redis) das chamadas de COMENTÁRIOS à API do ClickUp.
 *
 * - Comentários usam no máximo 20 chamadas por minuto (janela fixa por minuto),
 *   somadas entre API e workers, para reservar a maior parte do orçamento do
 *   token para a sincronização de tarefas.
 * - Respeita os cabeçalhos do ClickUp: se X-RateLimit-Remaining ficar abaixo da
 *   reserva, ou vier 429, os comentários recuam até X-RateLimit-Reset (ou 60 s).
 * - Nunca lança erro cru para a tela: quem chama recebe ClickUpCommentsBusyError
 *   e mostra "comentários carregando, tente em instantes".
 */

export const COMMENT_CALLS_PER_MINUTE = 20;
/** Abaixo deste saldo do token, comentários param e deixam o restante para as tarefas. */
export const COMMENT_RESERVED_REMAINING = 40;
export const COMMENT_DEFAULT_BACKOFF_MS = 60_000;

export class ClickUpCommentsBusyError extends Error {
    constructor(public readonly retryAfterMs: number) {
        super("Comentários carregando, tente em instantes.");
        this.name = "ClickUpCommentsBusyError";
    }
}

export interface RateLimitStore {
    /** Incrementa o contador e define expiração (s) na primeira vez; retorna o valor. */
    incr(key: string, ttlSeconds: number): Promise<number>;
    get(key: string): Promise<string | null>;
    set(key: string, value: string, ttlSeconds: number): Promise<void>;
}

export interface RateLimitHeaders {
    remaining?: number | null;
    resetAtMs?: number | null;
}

export function parseRateLimitHeaders(headers: Record<string, any> | undefined | null): RateLimitHeaders {
    if (!headers) return {};
    const read = (name: string) => {
        const value = headers[name] ?? headers[name.toLowerCase()];
        const number = Number(Array.isArray(value) ? value[0] : value);
        return Number.isFinite(number) ? number : null;
    };
    const reset = read("x-ratelimit-reset");
    return {
        remaining: read("x-ratelimit-remaining"),
        // O ClickUp envia o reset em segundos (epoch).
        resetAtMs: reset === null ? null : reset < 1e12 ? reset * 1000 : reset,
    };
}

export class ClickUpCommentRateLimiter {
    constructor(
        private readonly store: RateLimitStore,
        private readonly namespace: string,
        private readonly now: () => number = Date.now,
        private readonly perMinute = COMMENT_CALLS_PER_MINUTE,
    ) {}

    private get backoffKey() {
        return `${this.namespace}:clickup-comments:backoff-until`;
    }

    /** Reserva uma chamada; lança ClickUpCommentsBusyError se não houver orçamento. */
    async acquire(): Promise<void> {
        const now = this.now();
        const backoffUntil = Number(await this.store.get(this.backoffKey) || 0);
        if (backoffUntil > now) throw new ClickUpCommentsBusyError(backoffUntil - now);
        const minute = Math.floor(now / 60_000);
        const used = await this.store.incr(`${this.namespace}:clickup-comments:rate:${minute}`, 120);
        if (used > this.perMinute) throw new ClickUpCommentsBusyError((minute + 1) * 60_000 - now);
    }

    /** Lê os cabeçalhos de uma resposta bem-sucedida e recua se o saldo estiver baixo. */
    async observe(headers: RateLimitHeaders): Promise<void> {
        if (headers.remaining === null || headers.remaining === undefined) return;
        if (headers.remaining >= COMMENT_RESERVED_REMAINING) return;
        await this.backoffUntil(headers.resetAtMs ?? this.now() + COMMENT_DEFAULT_BACKOFF_MS);
    }

    /** Registra um 429 do ClickUp e devolve o erro "ocupado" para quem chamou. */
    async rateLimited(headers: RateLimitHeaders): Promise<ClickUpCommentsBusyError> {
        const until = headers.resetAtMs && headers.resetAtMs > this.now()
            ? headers.resetAtMs
            : this.now() + COMMENT_DEFAULT_BACKOFF_MS;
        await this.backoffUntil(until);
        return new ClickUpCommentsBusyError(until - this.now());
    }

    private async backoffUntil(untilMs: number) {
        const ttl = Math.max(1, Math.ceil((untilMs - this.now()) / 1000));
        await this.store.set(this.backoffKey, String(untilMs), ttl);
    }
}
