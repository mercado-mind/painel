import dotenv from 'dotenv';
import { Worker } from 'bullmq';
import { redis, redisConnection } from './config/redis';
import { SCALABLE_AUDIT_CLIENT_QUEUE } from './queues/queueNames';
import { MLAuditRoundJob, closeMLAuditQueue } from './queues/mlAuditQueue';
import { isScalableAuditEnabled } from './services/mlAuditFeature';
import { MLAuditRoundService } from './services/mlAuditRoundService';

dotenv.config();
if (!isScalableAuditEnabled()) {
    console.error('[AUDIT] Flag ML_SCALABLE_AUDIT_ENABLED desligada; worker não iniciado.');
    redis.disconnect();
    process.exit(0);
}

const worker = new Worker<MLAuditRoundJob>(SCALABLE_AUDIT_CLIENT_QUEUE,
    async (job) => MLAuditRoundService.process(job.data),
    { connection: redisConnection, concurrency: 3, lockDuration: 15 * 60_000 });

worker.on('failed', (job, error) => console.error(`[AUDIT] Rodada ${job?.id} falhou:`, error));
worker.on('error', (error) => console.error('[AUDIT] Erro de infraestrutura:', error));

let closing = false;
async function shutdown() {
    if (closing) return;
    closing = true;
    await worker.close();
    await closeMLAuditQueue();
    redis.disconnect();
}
process.once('SIGTERM', () => { void shutdown(); });
process.once('SIGINT', () => { void shutdown(); });
