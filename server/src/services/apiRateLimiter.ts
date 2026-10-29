/**
 * Limitador central por provedor (Meta Ads, Instagram, DataCrazy).
 * - Fila única por provedor, com intervalo mínimo entre chamadas.
 * - Meta: lê X-Business-Use-Case-Usage / X-App-Usage / X-Ad-Account-Usage e
 *   desacelera (>= 75%) ou pausa (>= 90% ou estimated_time_to_regain_access).
 * - 429 e códigos de limite da Meta (4, 17, 32, 613, 80000–80014): nova tentativa
 *   com espera exponencial (até 3 tentativas), depois pausa o provedor.
 * - Single-flight: a mesma chamada simultânea vira uma só.
 */
import { setTimeout as delay } from "node:timers/promises";

export type Provider = "meta_ads" | "instagram" | "datacrazy";

export const PROVIDER_LIMITS: Record<Provider, { minIntervalMs: number }> = {
    meta_ads: { minIntervalMs: 200 },
    instagram: { minIntervalMs: 250 },
    // Documentação DataCrazy: 60 requisições por minuto → uma a cada ~1,1 s.
    datacrazy: { minIntervalMs: 1100 },
};

export const META_RATE_LIMIT_CODES = new Set([4, 17, 32, 613, 80000, 80001, 80002, 80003, 80004, 80005, 80006, 80008, 80009, 80014]);

export class RateLimitedError extends Error {
    constructor(public provider: Provider, public retryAfterMs: number) {
        super(`Limite de consultas da ${provider === "datacrazy" ? "DataCrazy" : "Meta"} atingido. Tente de novo em ${Math.ceil(retryAfterMs / 60_000)} min.`);
    }
}

/**
 * Maior uso (%) informado nos cabeçalhos da Meta e o tempo para recuperar o acesso.
 * Formatos: X-App-Usage {"call_count":28,"total_time":25,"total_cputime":25};
 * X-Business-Use-Case-Usage {"<id>":[{"call_count":..,"estimated_time_to_regain_access":0,...}]};
 * X-Ad-Account-Usage {"acc_id_util_pct":9.67,"reset_time_duration":0}.
 */
export function parseMetaUsage(headers: { get(name: string): string | null }): { maxPct: number; regainMs: number } {
    let maxPct = 0;
    let regainMs = 0;
    const read = (name: string) => {
        try { const raw = headers.get(name); return raw ? JSON.parse(raw) : null; } catch { return null; }
    };
    const consider = (obj: Record<string, unknown> | null | undefined) => {
        if (!obj || typeof obj !== "object") return;
        for (const key of ["call_count", "total_time", "total_cputime", "acc_id_util_pct"]) {
            const value = Number((obj as Record<string, unknown>)[key]);
            if (Number.isFinite(value)) maxPct = Math.max(maxPct, value);
        }
        const regainMin = Number((obj as Record<string, unknown>).estimated_time_to_regain_access);
        if (Number.isFinite(regainMin) && regainMin > 0) regainMs = Math.max(regainMs, regainMin * 60_000);
        const reset = Number((obj as Record<string, unknown>).reset_time_duration);
        if (Number.isFinite(reset) && reset > 0 && maxPct >= 90) regainMs = Math.max(regainMs, reset * 1000);
    };
    consider(read("x-app-usage"));
    consider(read("x-ad-account-usage"));
    const buc = read("x-business-use-case-usage");
    if (buc && typeof buc === "object") for (const list of Object.values(buc)) if (Array.isArray(list)) list.forEach((item) => consider(item));
    return { maxPct, regainMs };
}

/** Espera antes da próxima chamada conforme o uso informado. */
export function usageDelayMs(maxPct: number, baseMs: number): number {
    if (maxPct >= 90) return 60_000;
    if (maxPct >= 75) return baseMs * 10;
    if (maxPct >= 50) return baseMs * 3;
    return baseMs;
}

/** Espera exponencial: 2 s, 4 s, 8 s… (com teto), respeitando Retry-After quando houver. */
export function backoffMs(attempt: number, retryAfterSeconds?: number | null): number {
    if (retryAfterSeconds && retryAfterSeconds > 0) return Math.min(retryAfterSeconds * 1000, 120_000);
    return Math.min(2000 * 2 ** attempt, 30_000);
}

export function isRateLimited(status: number, code?: number | null): boolean {
    return status === 429 || (code !== undefined && code !== null && META_RATE_LIMIT_CODES.has(Number(code)));
}

type State = { queue: Promise<void>; nextAt: number; pausedUntil: number; pending: Map<string, Promise<unknown>> };

export function createRateLimiter(now = Date.now, sleep: (ms: number) => Promise<unknown> = (ms) => delay(ms)) {
    const states = new Map<Provider, State>();
    const state = (provider: Provider) => {
        if (!states.has(provider)) states.set(provider, { queue: Promise.resolve(), nextAt: 0, pausedUntil: 0, pending: new Map() });
        return states.get(provider)!;
    };
    return {
        pausedFor(provider: Provider) { return Math.max(0, state(provider).pausedUntil - now()); },
        /**
         * Executa `call` na fila do provedor. `call` deve devolver { status, code?, retryAfter?, headers?, value }.
         * Repete em limite de taxa com espera exponencial; após 3 tentativas pausa o provedor e lança RateLimitedError.
         */
        async run<T>(provider: Provider, key: string, call: () => Promise<{ status: number; code?: number | null; retryAfter?: number | null; headers?: { get(name: string): string | null }; value: T }>): Promise<T> {
            const s = state(provider);
            if (s.pending.has(key)) return s.pending.get(key) as Promise<T>;
            const job = (async () => {
                for (let attempt = 0; attempt < 3; attempt += 1) {
                    const slot = s.queue.then(async () => {
                        const wait = Math.max(s.nextAt - now(), s.pausedUntil - now(), 0);
                        if (s.pausedUntil - now() > 120_000) throw new RateLimitedError(provider, s.pausedUntil - now());
                        if (wait > 0) await sleep(wait);
                        s.nextAt = now() + PROVIDER_LIMITS[provider].minIntervalMs;
                    });
                    s.queue = slot.catch(() => undefined);
                    await slot;
                    const result = await call();
                    if (result.headers && provider !== "datacrazy") {
                        const usage = parseMetaUsage(result.headers);
                        s.nextAt = Math.max(s.nextAt, now() + usageDelayMs(usage.maxPct, PROVIDER_LIMITS[provider].minIntervalMs));
                        if (usage.regainMs) s.pausedUntil = Math.max(s.pausedUntil, now() + usage.regainMs);
                    }
                    if (!isRateLimited(result.status, result.code)) return result.value;
                    const wait = backoffMs(attempt, result.retryAfter);
                    s.pausedUntil = Math.max(s.pausedUntil, now() + wait);
                }
                s.pausedUntil = Math.max(s.pausedUntil, now() + 5 * 60_000);
                throw new RateLimitedError(provider, s.pausedUntil - now());
            })().finally(() => s.pending.delete(key));
            s.pending.set(key, job);
            return job;
        },
    };
}

export const rateLimiter = createRateLimiter();
