import { Queue } from 'bullmq';
import { redisConnection } from '../config/redis';

export const LISTING_SYNC_QUEUE = 'listing-sync-queue';

let queue: Queue | undefined;

export function getListingSyncQueue(): Queue {
    if (!queue) {
        queue = new Queue(LISTING_SYNC_QUEUE, {
            connection: redisConnection,
            defaultJobOptions: {
                attempts: 3,
                backoff: { type: 'exponential', delay: 15_000 },
                removeOnComplete: true,
                removeOnFail: { age: 7 * 24 * 60 * 60, count: 1_000 },
            },
        });
    }
    return queue;
}
