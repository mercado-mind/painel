import { Queue } from 'bullmq';
import { redisConnection } from '../config/redis';
import { scopedQueueName } from './queueNames';

export const METRICS_DAILY_QUEUE = scopedQueueName('metrics-daily-snapshot-queue');
export const METRICS_BACKFILL_QUEUE = scopedQueueName('metrics-backfill-snapshot-queue');

let dailyQueue: Queue | null = null;
let backfillQueue: Queue | null = null;

const options = {
    connection: redisConnection,
    defaultJobOptions: {
        attempts: 3,
        backoff: { type: 'exponential' as const, delay: 15_000 },
        removeOnComplete: true,
        removeOnFail: { age: 7 * 24 * 60 * 60, count: 1_000 },
    },
};

export const getMetricsDailyQueue = (): Queue => {
    if (!dailyQueue) dailyQueue = new Queue(METRICS_DAILY_QUEUE, options);
    return dailyQueue;
};

export const getMetricsBackfillQueue = (): Queue => {
    if (!backfillQueue) backfillQueue = new Queue(METRICS_BACKFILL_QUEUE, options);
    return backfillQueue;
};
