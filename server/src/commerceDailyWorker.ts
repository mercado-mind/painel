import './config/env';
import { Worker } from 'bullmq';
import { redis, redisConnection } from './config/redis';
import { CommerceDailyJob, closeCommerceDailyQueue } from './queues/commerceDailyQueue';
import { COMMERCE_DAILY_CLIENT_QUEUE } from './queues/queueNames';
import { processCommerceDailyJob } from './services/commerceDailyJobProcessor';

const worker = new Worker<CommerceDailyJob>(COMMERCE_DAILY_CLIENT_QUEUE, processCommerceDailyJob,
    { connection: redisConnection, concurrency: Number(process.env.COMMERCE_WORKER_CONCURRENCY || 3), lockDuration: 30 * 60_000 });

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
