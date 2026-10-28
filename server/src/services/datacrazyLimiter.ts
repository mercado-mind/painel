/**
 * Limite GLOBAL do DataCrazy (60/min na API): todos os processos (Vercel e worker do Railway)
 * contam no mesmo contador no Redis, por minuto. Teto de 40 chamadas/min para sobrar folga.
 * Sem Redis disponível (ex.: testes), vale só o ritmo local de cada processo.
 */
export const DATACRAZY_GLOBAL_PER_MINUTE = Number(process.env.DATACRAZY_GLOBAL_PER_MINUTE) || 40;
const sleep = (ms: number, signal?: AbortSignal) => new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => { clearTimeout(t); reject(signal.reason ?? new Error("aborted")); }, { once: true });
});

type Counter = { incr(key: string): Promise<number>; expire(key: string, s: number): Promise<unknown>; status?: string };
let client: Counter | null | undefined;
async function redisClient(): Promise<Counter | null> {
    if (client !== undefined) return client;
    if (process.env.NODE_ENV === "test" || process.env.DATACRAZY_GLOBAL_LIMIT === "off") return (client = null);
    try { client = (await import("../config/redis")).redis as unknown as Counter; } catch { client = null; }
    return client;
}

/** Espera uma vaga no minuto atual (contador compartilhado). */
export async function acquireDataCrazySlot(signal?: AbortSignal, counter?: Counter | null, now = () => Date.now()) {
    const redis = counter === undefined ? await redisClient() : counter;
    if (!redis || (redis.status && redis.status !== "ready" && redis.status !== "connect")) return;
    for (let attempt = 0; attempt < 10; attempt++) {
        const minute = Math.floor(now() / 60_000);
        const key = `datacrazy:rate:${minute}`;
        let used: number;
        try { used = await redis.incr(key); if (used === 1) await redis.expire(key, 90); } catch { return; } // Redis fora: não trava a consulta
        if (used <= DATACRAZY_GLOBAL_PER_MINUTE) return;
        await sleep((minute + 1) * 60_000 - now() + 250, signal); // minuto cheio: espera o próximo
    }
    throw new Error("DataCrazy: fila de consultas cheia; tente de novo em alguns minutos.");
}
