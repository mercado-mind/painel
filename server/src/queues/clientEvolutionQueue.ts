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
        if (state === 'completed' || state === 'failed') await existing.remove();
        else return existing;
    }
    return getClientEvolutionQueue().add('baseline', { ownerId, reason }, { jobId: id, delay: delayMs });
}

export async function closeClientEvolutionQueue(): Promise<void> {
    await queue?.close();
    queue = undefined;
}
