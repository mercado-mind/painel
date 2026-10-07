import { Queue } from 'bullmq';
import { redisConnection } from '../config/redis';
import { COMMERCE_DAILY_CLIENT_QUEUE } from './queueNames';

export interface CommerceDailyJob {
    ownerId: string;
    mlUserId: string;
    clientName: string;
    metricDate: string;
    scopes: Array<'commerce' | 'advertising'>;
    commerceReconciliationDays?: number;
    /** Um dia no backfill inicial; 14 dias na reconciliação diária normal. */
    adsReconciliationDays?: number;
}

let queue: Queue<CommerceDailyJob> | undefined;

export function getCommerceDailyQueue(): Queue<CommerceDailyJob> {
    if (!queue) queue = new Queue(COMMERCE_DAILY_CLIENT_QUEUE, {
        connection: redisConnection,
        defaultJobOptions: {
            attempts: 5,
            backoff: { type: 'exponential', delay: 60_000 },
            removeOnComplete: { age: 30 * 24 * 60 * 60 },
            removeOnFail: { age: 30 * 24 * 60 * 60 },
        },
    });
    return queue;
}

export const commerceDailyJobId = (ownerId: string, metricDate: string) =>
    `commerce-daily-${metricDate}-${ownerId}`;

export async function closeCommerceDailyQueue(): Promise<void> {
    await queue?.close();
    queue = undefined;
}
