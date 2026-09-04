import { redis } from "../../config/redis";
import { LockLease, LockService } from "../../utils/lock";
import { getObservabilityContext, recordGatewayDecision } from "../../utils/observability";
import { effectiveGatewayRank, GatewayLane } from "./gatewayPolicy";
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

const RESERVE_GLOBAL_SCRIPT = `
    if ARGV[8] == '1' then
        redis.call('hincrby', KEYS[3], ARGV[1], 1)
        redis.call('expire', KEYS[3], 60)
    end

    local effective_rank = tonumber(ARGV[2])
    local native_rank = tonumber(ARGV[3])
    local pending = redis.call('hgetall', KEYS[3])
    local higher_pending = false
    local native_peer_pending = false

    for index = 1, #pending, 2 do
        local separator = string.find(pending[index], ':')
        local rank = tonumber(string.sub(pending[index], 1, separator - 1))
        local count = tonumber(pending[index + 1])
        if count > 0 and rank < effective_rank then higher_pending = true end
        if count > 0 and rank == effective_rank then native_peer_pending = true end
    end

    if higher_pending then return { 0, 1, 0 } end

    local promoted = effective_rank < native_rank
    if promoted and redis.call('get', KEYS[4]) and native_peer_pending then
        return { 0, 2, 0 }
    end

    local now = tonumber(ARGV[4])
    local next_at = tonumber(redis.call('get', KEYS[1]) or '0')
    local cooldown_until = tonumber(redis.call('get', KEYS[2]) or '0')
    local available_at = math.max(next_at, cooldown_until)
    if available_at > now then return { 0, 3, available_at - now } end

    redis.call('set', KEYS[1], tostring(now + tonumber(ARGV[5])), 'PX', 60000)
    if promoted then
        redis.call('set', KEYS[4], '1', 'PX', tonumber(ARGV[6]))
    elseif native_rank == 1 then
        redis.call('del', KEYS[4])
    end

    return { 1, 0, 0 }
`;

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
        const agingIntervalMs = positiveInteger(process.env.ML_GLOBAL_AGING_INTERVAL_MS, 4_000);
        const lane = currentLane();
        const context = getObservabilityContext();
        const isDurableBackground = lane.rank >= 2
            && String(context?.execution_class || '').startsWith('BACKGROUND');
        const regularMaxWaitMs = positiveInteger(process.env.ML_GLOBAL_MAX_WAIT_MS, 15_000);
        const backgroundMaxWaitMs = isDurableBackground
            ? positiveInteger(process.env.ML_GLOBAL_DURABLE_MAX_WAIT_MS, 120_000)
            : regularMaxWaitMs;
        const interactiveMaxWaitMs = positiveInteger(process.env.ML_GLOBAL_INTERACTIVE_MAX_WAIT_MS, 60_000);
        const maxWaitMs = lane.rank <= 1
            ? Math.max(regularMaxWaitMs, interactiveMaxWaitMs)
            : backgroundMaxWaitMs;
        const startedAt = Date.now();
        const nextKey = "ml:gateway:global:next_at";
        const cooldownKey = "ml:gateway:global:cooldown_until";
        const pendingKey = "ml:gateway:global:pending";
        const promotedTurnKey = "ml:gateway:global:promoted_turn_blocked";
        const laneField = `${lane.rank}:${lane.name}`;
        let pendingRegistered = false;
        let reservedEffectiveRank = lane.rank;

        try {
            while (Date.now() - startedAt < maxWaitMs) {
                const waitedMs = Date.now() - startedAt;
                const effectiveRank = effectiveGatewayRank(lane.rank, waitedMs, agingIntervalMs);
                const now = Date.now();
                const reservation = await redis.eval(
                    RESERVE_GLOBAL_SCRIPT,
                    4,
                    nextKey,
                    cooldownKey,
                    pendingKey,
                    promotedTurnKey,
                    laneField,
                    effectiveRank,
                    lane.rank,
                    now,
                    minIntervalMs,
                    Math.max(maxWaitMs * 2, 30_000),
                    lane.name,
                    pendingRegistered ? "0" : "1",
                ) as [number, number, number];
                pendingRegistered = true;

                const [reserved, reason, delay] = reservation.map(Number);
                if (!reserved) {
                    const remainingBudget = maxWaitMs - (Date.now() - startedAt);
                    if (reason === 3 && delay >= remainingBudget) {
                        throw new MLGatewayError("Orçamento global do Mercado Livre indisponível.", "ML_GATEWAY_WAIT_TIMEOUT", delay);
                    }
                    await wait(reason === 3 ? Math.min(delay, 250) : 50);
                    continue;
                }
                reservedEffectiveRank = effectiveRank;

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
