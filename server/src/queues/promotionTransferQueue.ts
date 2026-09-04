import { Queue } from 'bullmq';
import { redisConnection } from '../config/redis';
import { scopedQueueName } from './queueNames';

export const PROMOTION_TRANSFER_QUEUE = scopedQueueName('promotion-transfer-v1-queue');

let queue: Queue | undefined;

export function getPromotionTransferQueue(): Queue {
    if (!queue) {
        queue = new Queue(PROMOTION_TRANSFER_QUEUE, {
            connection: redisConnection,
            defaultJobOptions: {
                attempts: 4,
                backoff: { type: 'exponential', delay: 15_000 },
                removeOnComplete: { age: 24 * 60 * 60, count: 1_000 },
                removeOnFail: { age: 7 * 24 * 60 * 60, count: 1_000 },
            },
        });
    }
    return queue;
}
