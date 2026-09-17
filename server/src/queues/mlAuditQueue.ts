import { Queue } from 'bullmq';
import { redisConnection } from '../config/redis';
import { SCALABLE_AUDIT_CLIENT_QUEUE } from './queueNames';

export interface MLAuditRoundJob {
    runId: string;
    ownerId: string;
    round: number;
}

let queue: Queue<MLAuditRoundJob> | undefined;

export function getMLAuditQueue(): Queue<MLAuditRoundJob> {
    if (!queue) queue = new Queue<MLAuditRoundJob>(SCALABLE_AUDIT_CLIENT_QUEUE, {
        connection: redisConnection,
        defaultJobOptions: {
            attempts: 5,
            backoff: { type: 'exponential', delay: 30_000 },
            removeOnComplete: { age: 7 * 24 * 60 * 60 },
            removeOnFail: { age: 7 * 24 * 60 * 60 },
        },
    });
    return queue;
}

export async function closeMLAuditQueue(): Promise<void> {
    if (queue) await queue.close();
    queue = undefined;
}

export function auditRoundJobId(job: MLAuditRoundJob): string {
    return `audit-${job.runId}-${job.ownerId}-${job.round}`;
}
