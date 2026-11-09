import { Queue } from 'bullmq';
import { redisConnection } from '../config/redis';
import { scopedQueueName } from './queueNames';

/** Fila própria do "antes" da evolução do cliente: uma tarefa por vez, não disputa com sync, métricas ou robô. */
export const CLIENT_EVOLUTION_QUEUE = scopedQueueName('client-evolution-baseline-v1');

export interface ClientEvolutionJob { ownerId: string; reason: 'ml_connected' | 'sweep' | 'manual' }

let queue: Queue<ClientEvolutionJob> | undefined;

export function getClientEvolutionQueue(): Queue<ClientEvolutionJob> {
    if (!queue) queue = new Queue(CLIENT_EVOLUTION_QUEUE, {
        connection: redisConnection,
        defaultJobOptions: {
            attempts: 3,
            backoff: { type: 'exponential', delay: 10 * 60_000 },
            removeOnComplete: { age: 7 * 24 * 60 * 60 },
            removeOnFail: { age: 30 * 24 * 60 * 60 },
        },
    });
    return queue;
}

/** Um job por cliente na fila ao mesmo tempo (o id repetido é ignorado pelo BullMQ enquanto existir). */
export async function enqueueClientEvolution(ownerId: string, reason: ClientEvolutionJob['reason'], delayMs = 0) {
    const id = `client-evolution-${ownerId}`;
    const existing = await getClientEvolutionQueue().getJob(id);
    if (existing) {
        const state = await existing.getState();
        if (state !== 'completed' && state !== 'failed') return existing;
        // Outro chamador pode ter removido no mesmo instante: tudo bem, segue para criar.
        await existing.remove().catch(() => undefined);
    }
    return getClientEvolutionQueue().add('baseline', { ownerId, reason }, { jobId: id, delay: delayMs });
}

/**
 * Enfileira sem travar quem chamou: desiste depois de `timeoutMs` (Redis lento ou fora do ar) e só registra no log.
 * Quem ficou pendente volta para a fila na próxima vez que o cliente for aberto na tela.
 */
export async function enqueueClientEvolutionSoon(ownerId: string, reason: ClientEvolutionJob['reason'], delayMs = 0, timeoutMs = 3000) {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<'timeout'>((resolve) => { timer = setTimeout(() => resolve('timeout'), timeoutMs); });
    try {
        const result = await Promise.race([enqueueClientEvolution(ownerId, reason, delayMs).then(() => 'ok' as const), timeout]);
        if (result === 'timeout') console.error(`[EVOLUCAO] Fila sem resposta em ${timeoutMs} ms para ${ownerId}; entra de novo quando o cliente for aberto na tela.`);
        return result === 'ok';
    } catch (error: any) {
        console.error(`[EVOLUCAO] Fila indisponível para ${ownerId}:`, error?.message || error);
        return false;
    } finally {
        if (timer) clearTimeout(timer);
    }
}

export async function closeClientEvolutionQueue(): Promise<void> {
    await queue?.close();
    queue = undefined;
}
