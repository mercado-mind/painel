import { Queue } from 'bullmq';
import { redisConnection } from '../config/redis';
import { scopedQueueName } from './queueNames';

export const METRICS_REFRESH_QUEUE = scopedQueueName('metrics-refresh-queue');

let metricsRefreshQueue: Queue | null = null;

export function getMetricsRefreshQueue(): Queue {
    if (!metricsRefreshQueue) {
        metricsRefreshQueue = new Queue(METRICS_REFRESH_QUEUE, {
            connection: redisConnection,
            defaultJobOptions: {
                attempts: 3,
                backoff: { type: 'exponential', delay: 5_000 },
                removeOnComplete: true,
                removeOnFail: { age: 24 * 60 * 60, count: 1_000 },
            },
        });
    }
    return metricsRefreshQueue;
}

