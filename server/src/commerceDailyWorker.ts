import './config/env';
import { UnrecoverableError, Worker } from 'bullmq';
import { redis, redisConnection } from './config/redis';
import { CommerceDailyRunError, runCommerceDaily } from './commerceDaily';
import { CommerceDailyJob, closeCommerceDailyQueue } from './queues/commerceDailyQueue';
import { COMMERCE_DAILY_CLIENT_QUEUE } from './queues/queueNames';
import { CommerceDailyJobStore } from './services/commerceDailyJobStore';

const worker = new Worker<CommerceDailyJob>(COMMERCE_DAILY_CLIENT_QUEUE, async job => {
    const attempt = job.attemptsMade + 1;
    await CommerceDailyJobStore.markProcessing(job.data, attempt);
    try {
        if (job.data.scopes.length > 0) {
            await runCommerceDaily({
                metricDate: job.data.metricDate,
                client: job.data.mlUserId,
                ownerId: job.data.ownerId,
                scopes: job.data.scopes,
                throwOnFailure: true,
            });
            await job.updateData({ ...job.data, scopes: [] });
        }
    } catch (error) {
        const exhausted = attempt >= Number(job.opts.attempts || 1);
        if (!(error instanceof CommerceDailyRunError)) {
            const message = error instanceof Error ? error.message : String(error);
            if (exhausted) await CommerceDailyJobStore.markFailed(job.data, job.data.scopes, attempt, message);
            else await CommerceDailyJobStore.markRetry(job.data, job.data.scopes, attempt, message);
            throw error;
        }
        const failedScopes = [...new Set(error.failures.map(item => item.scope))];
        await job.updateData({ ...job.data, scopes: failedScopes });
        const permanent = error.failures.every(item => /invalid_grant|authorization code|refresh token may be expired/i.test(item.error));
        if (permanent || exhausted) {
            await CommerceDailyJobStore.markFailed(job.data, failedScopes, attempt, error.message);
            throw new UnrecoverableError(error.message);
        }
        await CommerceDailyJobStore.markRetry(job.data, failedScopes, attempt, error.message);
        throw error;
    }
    await CommerceDailyJobStore.markCompleted(job.data, attempt);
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
