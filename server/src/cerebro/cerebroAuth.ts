import { createHash, timingSafeEqual } from 'node:crypto';
import { NextFunction, Request, Response } from 'express';
import { redis } from '../config/redis';

/**
 * Autenticação do CÉREBRO por chave própria (header X-Cerebro-Key).
 * Só o hash SHA-256 da chave fica no ambiente (CEREBRO_API_KEY_SHA256); revogar = trocar o hash.
 */
export function cerebroAuth(req: Request, res: Response, next: NextFunction) {
    const expected = String(process.env.CEREBRO_API_KEY_SHA256 || '').trim().toLowerCase();
    const provided = String(req.header('x-cerebro-key') || '');
    if (!expected || !provided) return res.status(401).json({ error: 'nao_autorizado' });

    const providedHash = createHash('sha256').update(provided).digest('hex');
    const a = Buffer.from(providedHash, 'hex');
    const b = Buffer.from(expected, 'hex');
    if (a.length !== b.length || !timingSafeEqual(a, b)) return res.status(401).json({ error: 'nao_autorizado' });
    return next();
}

const windows = [
    { name: 'min', ms: 60_000, max: Number(process.env.CEREBRO_API_MAX_PER_MIN ?? 60) },
    { name: '15min', ms: 15 * 60_000, max: Number(process.env.CEREBRO_API_MAX_PER_15MIN ?? 500) },
];

/** Limite de entrada do CÉREBRO em Redis (vale entre réplicas e sobrevive a reinícios). */
export async function cerebroRateLimit(req: Request, res: Response, next: NextFunction) {
    try {
        for (const window of windows) {
            const bucket = Math.floor(Date.now() / window.ms);
            const key = `cerebro:api:${window.name}:${bucket}`;
            const count = await redis.incr(key);
            if (count === 1) await redis.pexpire(key, window.ms);
            if (count > window.max) {
                res.setHeader('Retry-After', String(Math.ceil(window.ms / 1000)));
                return res.status(429).json({ error: 'limite_cerebro', janela: window.name });
            }
        }
        return next();
    } catch {
        return res.status(503).json({ error: 'limitador_indisponivel' });
    }
}
