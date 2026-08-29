import { redis } from "../../config/redis";
import { LockLease, LockService } from "../../utils/lock";
import { getObservabilityContext, recordGatewayDecision } from "../../utils/observability";
import { effectiveGatewayRank, GatewayLane, shouldYieldPromotedTurn } from "./gatewayPolicy";
import { MLGatewayCommand, MLGatewayDecision } from "./gatewayContract";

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

function currentLane(): GatewayLane {
    const context = getObservabilityContext();
    const priority = context?.priority || "P2";
    const executionClass = context?.execution_class || "DIRECT";
    if (priority === "P1") return { priority, name: "p1", rank: 0 };
    if (priority === "P2" && executionClass === "DIRECT") return { priority, name: "p2_interactive", rank: 1 };
    if (priority === "P2") return { priority, name: "p2_background", rank: 2 };
    if (priority === "P3") return { priority, name: "p3", rank: 3 };
    return { priority, name: "p4", rank: 4 };
}

async function leavePendingLane(key: string, field: string): Promise<void> {
    await redis.eval(`
        local value = redis.call('hincrby', KEYS[1], ARGV[1], -1)
        if value <= 0 then redis.call('hdel', KEYS[1], ARGV[1]) end
        return value
    `, 1, key, field);
}

async function hasHigherPriority(key: string, rank: number): Promise<boolean> {
    const pending = await redis.hgetall(key);
    return Object.entries(pending).some(([field, count]) =>
        Number(count) > 0 && Number(field.split(":", 1)[0]) < rank
    );
}

async function hasPendingNativeRank(key: string, rank: number): Promise<boolean> {
    const pending = await redis.hgetall(key);
    return Object.entries(pending).some(([field, count]) =>
        Number(count) > 0 && Number(field.split(":", 1)[0]) === rank
    );
}

/** Gateway ML com orçamento global e política especializada de Billing. */
export class MLGateway {
    static execute<T>(command: MLGatewayCommand<T>): Promise<T> {
        return command.bucket === "billing"
            ? this.scheduleBilling(command.work)
            : this.scheduleGlobal(command.work);
    }

    /** Reserva global de início de request: aproximadamente 3 req/s por Client ID. */
    private static async scheduleGlobal<T>(work: (decision: MLGatewayDecision) => Promise<T>): Promise<T> {
        const minIntervalMs = positiveInteger(process.env.ML_GLOBAL_MIN_INTERVAL_MS, 333);
        const maxWaitMs = positiveInteger(process.env.ML_GLOBAL_MAX_WAIT_MS, 15_000);
        const agingIntervalMs = positiveInteger(process.env.ML_GLOBAL_AGING_INTERVAL_MS, 4_000);
        const startedAt = Date.now();
        const nextKey = "ml:gateway:global:next_at";
        const cooldownKey = "ml:gateway:global:cooldown_until";
        const pendingKey = "ml:gateway:global:pending";
        const promotedTurnKey = "ml:gateway:global:promoted_turn_blocked";
        const lane = currentLane();
        const laneField = `${lane.rank}:${lane.name}`;
        let pendingRegistered = false;
        let reservedEffectiveRank = lane.rank;

        try {
            await redis.hincrby(pendingKey, laneField, 1);
            await redis.expire(pendingKey, 60);
            pendingRegistered = true;
            while (Date.now() - startedAt < maxWaitMs) {
                const waitedMs = Date.now() - startedAt;
                const effectiveRank = effectiveGatewayRank(lane.rank, waitedMs, agingIntervalMs);
                if (await hasHigherPriority(pendingKey, effectiveRank)) {
                    await wait(50);
                    continue;
                }
                const promoted = effectiveRank < lane.rank;
                if (promoted && shouldYieldPromotedTurn(
                    true,
                    Boolean(await redis.get(promotedTurnKey)),
                    await hasPendingNativeRank(pendingKey, effectiveRank),
                )) {
                    await wait(50);
                    continue;
                }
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
                    const lockedWaitMs = Date.now() - startedAt;
                    const lockedEffectiveRank = effectiveGatewayRank(lane.rank, lockedWaitMs, agingIntervalMs);
                    if (await hasHigherPriority(pendingKey, lockedEffectiveRank)) continue;
                    const lockedPromoted = lockedEffectiveRank < lane.rank;
                    if (lockedPromoted && shouldYieldPromotedTurn(
                        true,
                        Boolean(await redis.get(promotedTurnKey)),
                        await hasPendingNativeRank(pendingKey, lockedEffectiveRank),
                    )) continue;
                    const [lockedNextRaw, lockedCooldownRaw] = await redis.mget(nextKey, cooldownKey);
                    const lockedNow = Date.now();
                    const lockedAvailableAt = Math.max(Number(lockedNextRaw || 0), Number(lockedCooldownRaw || 0));
                    if (lockedAvailableAt > lockedNow) continue;
                    await redis.set(nextKey, String(lockedNow + minIntervalMs), "PX", 60_000);
                    if (lockedPromoted) {
                        await redis.set(promotedTurnKey, "1", "PX", Math.max(maxWaitMs * 2, 30_000));
                    } else if (lane.rank === 1) {
                        await redis.del(promotedTurnKey);
                    }
                    reservedEffectiveRank = lockedEffectiveRank;
                } finally {
                    await LockService.releaseLease(lease).catch(() => false);
                }

                const decision: MLGatewayDecision = {
                    bucket: "global",
                    waitMs: Date.now() - startedAt,
                    cooldownApplied: false,
                    priority: lane.priority,
                    lane: lane.name,
                    originalRank: lane.rank,
                    effectiveRank: reservedEffectiveRank,
                    promoted: reservedEffectiveRank < lane.rank,
                };
                recordGatewayDecision(decision);
                try {
                    return await work(decision);
                } catch (error: any) {
                    if (error?.response?.status === 429) {
                        const cooldown = retryAfterMs(error);
                        await redis.set(cooldownKey, String(Date.now() + cooldown), "PX", Math.max(cooldown, 1));
                        recordGatewayDecision({
                            bucket: "global", waitMs: Date.now() - startedAt, cooldownApplied: true,
                            priority: lane.priority, lane: lane.name,
                            originalRank: decision.originalRank,
                            effectiveRank: decision.effectiveRank,
                            promoted: decision.promoted,
                        });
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
        } finally {
            if (pendingRegistered) await leavePendingLane(pendingKey, laneField).catch(() => undefined);
        }
    }

    private static async scheduleBilling<T>(work: (decision: MLGatewayDecision) => Promise<T>): Promise<T> {
        const minIntervalMs = positiveInteger(process.env.ML_BILLING_MIN_INTERVAL_MS, 15_000);
        // Um job durável precisa aguardar o próximo lote e eventuais cooldowns,
        // sem abandonar a cobertura financeira depois do primeiro batch.
        const maxWaitMs = Math.max(
            positiveInteger(process.env.ML_BILLING_MAX_WAIT_MS, 70_000),
            minIntervalMs + 5_000,
        );
        const startedAt = Date.now();
        const nextKey = "ml:gateway:billing:next_at";
        const cooldownKey = "ml:gateway:billing:cooldown_until";
        let lease: LockLease | null = null;
        const lane = currentLane();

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

                const decision: MLGatewayDecision = {
                    bucket: "billing",
                    waitMs: Date.now() - startedAt,
                    cooldownApplied: false,
                    priority: lane.priority,
                    lane: lane.name,
                    originalRank: lane.rank,
                    effectiveRank: lane.rank,
                    promoted: false,
                };
                recordGatewayDecision(decision);
                try {
                    return await work(decision);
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
                            priority: lane.priority,
                            lane: lane.name,
                            originalRank: lane.rank,
                            effectiveRank: lane.rank,
                            promoted: false,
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
