import { Queue } from 'bullmq';
import { redisConnection } from '../config/redis';
import { LocalListingRow } from '../services/listingPersistenceService';
import { scopedQueueName } from './queueNames';

export const LISTING_PERSISTENCE_QUEUE = scopedQueueName('listing-persistence-v1');

export type ListingPersistenceJob = Readonly<{ row: LocalListingRow }>;

let queue: Queue<ListingPersistenceJob> | undefined;

export function getListingPersistenceQueue(): Queue<ListingPersistenceJob> {
    if (!queue) {
        queue = new Queue<ListingPersistenceJob>(LISTING_PERSISTENCE_QUEUE, {
            connection: redisConnection,
            defaultJobOptions: {
                attempts: 8,
                backoff: { type: 'exponential', delay: 5_000 },
                removeOnComplete: true,
                removeOnFail: { age: 7 * 24 * 60 * 60, count: 1_000 },
            },
        });
    }
    return queue;
}

export async function closeListingPersistenceQueue(): Promise<void> {
    if (!queue) return;
    await queue.close();
    queue = undefined;
}
