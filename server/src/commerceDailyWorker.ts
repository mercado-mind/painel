import './config/env';
import { UnrecoverableError, Worker } from 'bullmq';
import { redis, redisConnection } from './config/redis';
import { CommerceDailyRunError, runCommerceDaily } from './commerceDaily';
import { CommerceDailyJob, closeCommerceDailyQueue } from './queues/commerceDailyQueue';
import { COMMERCE_DAILY_CLIENT_QUEUE } from './queues/queueNames';

const worker = new Worker<CommerceDailyJob>(COMMERCE_DAILY_CLIENT_QUEUE, async job => {
    try {
        await runCommerceDaily({
            metricDate: job.data.metricDate,
            client: job.data.mlUserId,
            scopes: job.data.scopes,
            throwOnFailure: true,
        });
    } catch (error) {
        if (!(error instanceof CommerceDailyRunError)) throw error;
        const failedScopes = [...new Set(error.failures.map(item => item.scope))];
        await job.updateData({ ...job.data, scopes: failedScopes });
        const permanent = error.failures.every(item => /invalid_grant|authorization code|refresh token may be expired/i.test(item.error));
        if (permanent) throw new UnrecoverableError(error.message);
        throw error;
    }
}, { connection: redisConnection, concurrency: Number(process.env.COMMERCE_WORKER_CONCURRENCY || 3), lockDuration: 30 * 60_000 });

worker.on('failed', (job, error) => console.error(`[COMMERCE-WORKER] ${job?.id} falhou:`, error.message));
worker.on('error', error => console.error('[COMMERCE-WORKER] Infraestrutura:', error));

let closing = false;
async function shutdown() {
    if (closing) return;
    closing = true;
    await worker.close();
    await closeCommerceDailyQueue();
    redis.disconnect();
}
process.once('SIGTERM', () => void shutdown());
process.once('SIGINT', () => void shutdown());
