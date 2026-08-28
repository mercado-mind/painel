import { redis } from "../../config/redis";
import { LockLease, LockService } from "../../utils/lock";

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

/** Primeira fatia do Gateway ML: política distribuída exclusiva de Billing. */
export class MLGateway {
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
