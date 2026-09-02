import { redis } from "../config/redis";
import { LockService } from "./lock";

type SingleFlightOptions = {
    lockTtlSeconds?: number;
    resultTtlSeconds?: number;
    waitTimeoutMs?: number;
    pollIntervalMs?: number;
};

export type SingleFlightResult<T> = {
    value: T;
    source: "fresh" | "cache" | "shared";
};

const localFlights = new Map<string, Promise<SingleFlightResult<unknown>>>();

const wait = (milliseconds: number) =>
    new Promise((resolve) => setTimeout(resolve, milliseconds));

async function readCached<T>(key: string): Promise<T | undefined> {
    const raw = await redis.get(key);
    if (raw === null) return undefined;
    return JSON.parse(raw) as T;
}

/** Deduplica trabalhos caros localmente e entre instâncias via Redis. */
export async function distributedSingleFlight<T>(
    key: string,
    work: () => Promise<T>,
    options: SingleFlightOptions = {},
): Promise<SingleFlightResult<T>> {
    const currentFlight = localFlights.get(key);
    if (currentFlight) {
        const current = await currentFlight;
        return { value: current.value as T, source: "shared" };
    }

    const execute = runDistributedSingleFlight(key, work, options);
    localFlights.set(key, execute as Promise<SingleFlightResult<unknown>>);

    try {
        return await execute;
    } finally {
        if (localFlights.get(key) === execute) localFlights.delete(key);
    }
}

/** Remove cached results for a bounded application prefix. */
export async function invalidateSingleFlightPrefix(prefix: string): Promise<void> {
    let cursor = '0';
    const pattern = `singleflight:result:${prefix}*`;
    do {
        const [nextCursor, keys] = await redis.scan(cursor, 'MATCH', pattern, 'COUNT', 100);
        cursor = nextCursor;
        if (keys.length) await redis.del(...keys);
    } while (cursor !== '0');
}

async function runDistributedSingleFlight<T>(
    key: string,
    work: () => Promise<T>,
    options: SingleFlightOptions,
): Promise<SingleFlightResult<T>> {
    const lockTtlSeconds = options.lockTtlSeconds ?? 90;
    const resultTtlSeconds = options.resultTtlSeconds ?? 300;
    const waitTimeoutMs = options.waitTimeoutMs ?? 30_000;
    const pollIntervalMs = options.pollIntervalMs ?? 250;
    const resultKey = `singleflight:result:${key}`;
    const lockKey = `singleflight:${key}`;

    const cached = await readCached<T>(resultKey);
    if (cached !== undefined) return { value: cached, source: "cache" };

    const lease = await LockService.acquireLease(lockKey, lockTtlSeconds);
    if (lease) {
        try {
            const value = await work();
            await redis.set(resultKey, JSON.stringify(value), "EX", resultTtlSeconds);
            return { value, source: "fresh" };
        } finally {
            await LockService.releaseLease(lease);
        }
    }

    const deadline = Date.now() + waitTimeoutMs;
    while (Date.now() < deadline) {
        await wait(pollIntervalMs);
        const shared = await readCached<T>(resultKey);
        if (shared !== undefined) return { value: shared, source: "shared" };
    }

    const error = new Error("A atualização dessas métricas já está em andamento. Tente novamente em instantes.");
    (error as any).code = "SINGLE_FLIGHT_TIMEOUT";
    throw error;
}
