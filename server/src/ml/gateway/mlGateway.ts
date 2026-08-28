import { redis } from "../../config/redis";
import { LockLease, LockService } from "../../utils/lock";
import { recordGatewayDecision } from "../../utils/observability";

const wait = (milliseconds: number) =>
    new Promise((resolve) => setTimeout(resolve, milliseconds));

function positiveInteger(value: string | undefined, fallback: number): number {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
}

function retryAfterMs(error: any): number {
    const raw = error?.response?.headers?.["retry-after"];
    const seconds = Number(raw);
    if (Number.isFinite(seconds) && seconds > 0) return seconds * 1000;

    const date = Date.parse(String(raw || ""));
    if (Number.isFinite(date)) return Math.max(0, date - Date.now());
    return positiveInteger(process.env.ML_BILLING_COOLDOWN_MS, 60_000);
}

export class MLGatewayError extends Error {
    constructor(
        message: string,
        public readonly code: "ML_GATEWAY_WAIT_TIMEOUT" | "ML_GATEWAY_UNAVAILABLE",
        public readonly waitMs?: number,
    ) {
        super(message);
        this.name = "MLGatewayError";
    }
}

/** Gateway ML com orçamento global e política especializada de Billing. */
export class MLGateway {
    /** Reserva global de início de request: aproximadamente 3 req/s por Client ID. */
    static async scheduleGlobal<T>(work: () => Promise<T>): Promise<T> {
        const minIntervalMs = positiveInteger(process.env.ML_GLOBAL_MIN_INTERVAL_MS, 333);
        const maxWaitMs = positiveInteger(process.env.ML_GLOBAL_MAX_WAIT_MS, 15_000);
        const startedAt = Date.now();
        const nextKey = "ml:gateway:global:next_at";
        const cooldownKey = "ml:gateway:global:cooldown_until";

        try {
            while (Date.now() - startedAt < maxWaitMs) {
                const [nextRaw, cooldownRaw] = await redis.mget(nextKey, cooldownKey);
                const now = Date.now();
                const availableAt = Math.max(Number(nextRaw || 0), Number(cooldownRaw || 0));
                if (availableAt > now) {
                    const remainingBudget = maxWaitMs - (now - startedAt);
                    const delay = availableAt - now;
                    if (delay >= remainingBudget) {
                        throw new MLGatewayError("Orçamento global do Mercado Livre indisponível.", "ML_GATEWAY_WAIT_TIMEOUT", delay);
                    }
                    await wait(Math.min(delay, 250));
                    continue;
                }

                const lease = await LockService.acquireLease("ml:gateway:global:reservation", 5);
                if (!lease) {
                    await wait(25);
                    continue;
                }

                try {
                    const [lockedNextRaw, lockedCooldownRaw] = await redis.mget(nextKey, cooldownKey);
                    const lockedNow = Date.now();
                    const lockedAvailableAt = Math.max(Number(lockedNextRaw || 0), Number(lockedCooldownRaw || 0));
                    if (lockedAvailableAt > lockedNow) continue;
                    await redis.set(nextKey, String(lockedNow + minIntervalMs), "PX", 60_000);
                } finally {
                    await LockService.releaseLease(lease).catch(() => false);
                }

                recordGatewayDecision({ bucket: "global", waitMs: Date.now() - startedAt });
                try {
                    return await work();
                } catch (error: any) {
                    if (error?.response?.status === 429) {
                        const cooldown = retryAfterMs(error);
                        await redis.set(cooldownKey, String(Date.now() + cooldown), "PX", Math.max(cooldown, 1));
                        recordGatewayDecision({ bucket: "global", waitMs: Date.now() - startedAt, cooldownApplied: true });
                    }
                    throw error;
                }
            }
            throw new MLGatewayError("Orçamento global do Mercado Livre indisponível.", "ML_GATEWAY_WAIT_TIMEOUT");
        } catch (error) {
            if (error instanceof MLGatewayError || (error as any)?.response) throw error;
            throw new MLGatewayError(
                "Gateway distribuído indisponível; chamada ao Mercado Livre bloqueada por segurança.",
                "ML_GATEWAY_UNAVAILABLE",
            );
        }
    }

    static async scheduleBilling<T>(work: () => Promise<T>): Promise<T> {
        const minIntervalMs = positiveInteger(process.env.ML_BILLING_MIN_INTERVAL_MS, 15_000);
        const maxWaitMs = positiveInteger(process.env.ML_BILLING_MAX_WAIT_MS, 4_500);
        const startedAt = Date.now();
        const nextKey = "ml:gateway:billing:next_at";
        const cooldownKey = "ml:gateway:billing:cooldown_until";
        let lease: LockLease | null = null;

        try {
            while (Date.now() - startedAt < maxWaitMs) {
                const [nextRaw, cooldownRaw] = await redis.mget(nextKey, cooldownKey);
                const now = Date.now();
                const availableAt = Math.max(Number(nextRaw || 0), Number(cooldownRaw || 0));
                if (availableAt > now) {
                    const remainingBudget = maxWaitMs - (now - startedAt);
                    const delay = availableAt - now;
                    if (delay >= remainingBudget) {
                        throw new MLGatewayError(
                            "Billing aguardando orçamento global do Mercado Livre.",
                            "ML_GATEWAY_WAIT_TIMEOUT",
                            delay,
                        );
                    }
                    await wait(Math.min(delay, 500));
                    continue;
                }

                lease = await LockService.acquireLease("ml:gateway:billing", 10);
                if (!lease) {
                    await wait(100);
                    continue;
                }

                // Revalida sob lock para evitar corrida entre instâncias.
                const [lockedNextRaw, lockedCooldownRaw] = await redis.mget(nextKey, cooldownKey);
                const lockedNow = Date.now();
                const lockedAvailableAt = Math.max(
                    Number(lockedNextRaw || 0),
                    Number(lockedCooldownRaw || 0),
                );
                if (lockedAvailableAt > lockedNow) {
                    await LockService.releaseLease(lease);
                    lease = null;
                    continue;
                }

                await redis.set(
                    nextKey,
                    String(lockedNow + minIntervalMs),
                    "PX",
                    Math.max(minIntervalMs * 2, 60_000),
                );

                recordGatewayDecision({ bucket: "billing", waitMs: Date.now() - startedAt });
                try {
                    return await work();
                } catch (error: any) {
                    if (error?.response?.status === 429) {
                        const cooldownUntil = Date.now() + retryAfterMs(error);
                        await redis.set(
                            cooldownKey,
                            String(cooldownUntil),
                            "PX",
                            Math.max(cooldownUntil - Date.now(), 1),
                        );
                        recordGatewayDecision({
                            bucket: "billing",
                            waitMs: Date.now() - startedAt,
                            cooldownApplied: true,
                        });
                    }
                    throw error;
                }
            }

            throw new MLGatewayError(
                "Billing aguardando orçamento global do Mercado Livre.",
                "ML_GATEWAY_WAIT_TIMEOUT",
            );
        } catch (error) {
            if (error instanceof MLGatewayError || (error as any)?.response) throw error;
            throw new MLGatewayError(
                "Gateway distribuído indisponível; chamada ao Billing bloqueada por segurança.",
                "ML_GATEWAY_UNAVAILABLE",
            );
        } finally {
            if (lease) await LockService.releaseLease(lease).catch(() => false);
        }
    }
}
