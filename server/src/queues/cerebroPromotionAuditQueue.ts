import { Queue } from 'bullmq';
import { redisConnection } from '../config/redis';
import { scopedQueueName } from './queueNames';

export const CEREBRO_PROMOTION_AUDIT_QUEUE = scopedQueueName('cerebro-promotion-audit-v1-queue');

export interface CerebroPromotionAuditJob {
    auditJobId: string;
}

let queue: Queue<CerebroPromotionAuditJob> | undefined;

export function getCerebroPromotionAuditQueue(): Queue<CerebroPromotionAuditJob> {
    if (!queue) {
        queue = new Queue<CerebroPromotionAuditJob>(CEREBRO_PROMOTION_AUDIT_QUEUE, {
            connection: redisConnection,
            defaultJobOptions: {
                attempts: 3,
                backoff: { type: 'exponential', delay: 60_000 },
                removeOnComplete: { age: 7 * 24 * 60 * 60, count: 1_000 },
                removeOnFail: { age: 7 * 24 * 60 * 60, count: 1_000 },
            },
        });
    }
    return queue;
}
