import { Queue } from 'bullmq';
import { redisConnection } from '../config/redis';
import { scopedQueueName } from './queueNames';

// Fila do fluxo de anúncio (geração de imagem). Mesmo molde do listing-sync.
export const ANUNCIO_FLOW_QUEUE = scopedQueueName('anuncio-flow-queue');

let queue: Queue | undefined;

export function getAnuncioFlowQueue(): Queue {
    if (!queue) {
        queue = new Queue(ANUNCIO_FLOW_QUEUE, {
            connection: redisConnection,
            defaultJobOptions: {
                attempts: 3,
                backoff: { type: 'exponential', delay: 20_000 },
                removeOnComplete: true,
                removeOnFail: { age: 7 * 24 * 60 * 60, count: 1_000 },
            },
        });
    }
    return queue;
}

export async function closeAnuncioFlowQueue(): Promise<void> {
    if (!queue) return;
    await queue.close();
    queue = undefined;
}
