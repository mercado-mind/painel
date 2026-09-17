import { redis } from "../config/redis";
import { randomUUID } from "node:crypto";

const RELEASE_IF_OWNER_SCRIPT = `
if redis.call("get", KEYS[1]) == ARGV[1] then
    return redis.call("del", KEYS[1])
end
return 0
`;
const RENEW_IF_OWNER_SCRIPT = `
if redis.call("get", KEYS[1]) == ARGV[1] then
    return redis.call("expire", KEYS[1], ARGV[2])
end
return 0
`;

export interface LockLease {
    key: string;
    token: string;
}

export class LockService {
    /** Adquire um lease com token para liberação segura. */
    static async acquireLease(key: string, ttlSeconds: number = 300): Promise<LockLease | null> {
        const redisKey = `lock:${key}`;
        const token = randomUUID();
        const result = await redis.set(redisKey, token, "EX", ttlSeconds, "NX");
        return result === "OK" ? { key: redisKey, token } : null;
    }

    /** Libera o lease somente se a execução atual ainda for sua proprietária. */
    static async releaseLease(lease: LockLease): Promise<boolean> {
        const released = await redis.eval(
            RELEASE_IF_OWNER_SCRIPT,
            1,
            lease.key,
            lease.token,
        );
        return Number(released) === 1;
    }

    static async renewLease(lease: LockLease, ttlSeconds: number): Promise<boolean> {
        const renewed = await redis.eval(RENEW_IF_OWNER_SCRIPT, 1, lease.key, lease.token, ttlSeconds);
        return Number(renewed) === 1;
    }

    /**
     * Tenta adquirir um lock.
     * @param key Chave do lock
     * @param ttlSeconds Tempo de vida em segundos
     * @returns true se adquiriu, false se já estava ocupado
     */
    static async acquire(key: string, ttlSeconds: number = 300): Promise<boolean> {
        const result = await redis.set(`lock:${key}`, "locked", "EX", ttlSeconds, "NX");
        return result === "OK";
    }

    /**
     * Libera um lock.
     * @param key Chave do lock
     */
    static async release(key: string): Promise<void> {
        await redis.del(`lock:${key}`);
    }

    /**
     * Executa uma função com garantia de lock.
     */
    static async withLock<T>(key: string, fn: () => Promise<T>, ttlSeconds: number = 300): Promise<T | null> {
        const acquired = await this.acquire(key, ttlSeconds);
        if (!acquired) return null;

        try {
            return await fn();
        } finally {
            await this.release(key);
        }
    }
}
