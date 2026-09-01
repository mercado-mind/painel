import { Queue } from 'bullmq';
import { redisConnection } from '../config/redis';
import { scopedQueueName } from './queueNames';

export const HEALTH_REFRESH_QUEUE = scopedQueueName('health-refresh-queue');

let healthQueue: Queue | undefined;

export function getHealthRefreshQueue(): Queue {
    if (!healthQueue) {
        healthQueue = new Queue(HEALTH_REFRESH_QUEUE, {
            connection: redisConnection,
            defaultJobOptions: {
                attempts: 3,
                backoff: { type: 'exponential', delay: 15_000 },
                removeOnComplete: true,
                removeOnFail: { age: 24 * 60 * 60, count: 500 },
            },
        });
    }
    return healthQueue;
}
