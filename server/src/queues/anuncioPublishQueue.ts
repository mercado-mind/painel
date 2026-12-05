import { Queue } from 'bullmq';
import { redisConnection } from '../config/redis';
import { scopedQueueName } from './queueNames';

// Fila da Fase 2 do fluxo de anúncio (copy + publicação no ML). Mesmo molde do listing-sync.
export const ANUNCIO_PUBLISH_QUEUE = scopedQueueName('anuncio-publish-queue');

let queue: Queue | undefined;

export function getAnuncioPublishQueue(): Queue {
    if (!queue) {
        queue = new Queue(ANUNCIO_PUBLISH_QUEUE, {
            connection: redisConnection,
            defaultJobOptions: {
                attempts: 2,
                backoff: { type: 'exponential', delay: 30_000 },
                removeOnComplete: true,
                removeOnFail: { age: 7 * 24 * 60 * 60, count: 1_000 },
            },
        });
    }
    return queue;
}

export async function closeAnuncioPublishQueue(): Promise<void> {
    if (!queue) return;
    await queue.close();
    queue = undefined;
}
