import { Queue } from 'bullmq';
import { redisConnection } from '../config/redis';
import { scopedQueueName } from './queueNames';

// V2 is intentionally isolated from legacy jobs that used a different payload.
export const LISTING_SYNC_QUEUE = scopedQueueName('listing-sync-v2-queue');

let queue: Queue | undefined;

export function getListingSyncQueue(): Queue {
    if (!queue) {
        queue = new Queue(LISTING_SYNC_QUEUE, {
            connection: redisConnection,
            defaultJobOptions: {
                attempts: 5,
                backoff: { type: 'exponential', delay: 15_000 },
                removeOnComplete: true,
                removeOnFail: { age: 7 * 24 * 60 * 60, count: 1_000 },
            },
        });
    }
    return queue;
}

export async function closeListingSyncQueue(): Promise<void> {
    if (!queue) return;
    await queue.close();
    queue = undefined;
}
