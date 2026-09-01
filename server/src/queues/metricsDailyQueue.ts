import { Queue } from 'bullmq';
import { redisConnection } from '../config/redis';
import { scopedQueueName } from './queueNames';

export const METRICS_DAILY_QUEUE = scopedQueueName('metrics-daily-snapshot-queue');

let queue: Queue | null = null;

export const getMetricsDailyQueue = (): Queue => {
    if (!queue) {
        queue = new Queue(METRICS_DAILY_QUEUE, {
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
};
