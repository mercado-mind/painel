import { redis } from "../config/redis";

export class LockService {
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
