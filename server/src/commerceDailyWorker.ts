import './config/env';
import { Worker } from 'bullmq';
import { redis, redisConnection } from './config/redis';
import { CommerceDailyJob, closeCommerceDailyQueue } from './queues/commerceDailyQueue';
import { COMMERCE_DAILY_CLIENT_QUEUE } from './queues/queueNames';
import { processCommerceDailyJob } from './services/commerceDailyJobProcessor';
import { MLPriceService } from './services/mlPriceService';
import { installAxiosObservability, runWithObservabilityContext } from './utils/observability';

interface PricingBatchJob {
    ownerId: string;
    items: any[];
    taxRate: number;
}

installAxiosObservability();

const worker = new Worker<CommerceDailyJob>(COMMERCE_DAILY_CLIENT_QUEUE, job => runWithObservabilityContext({
    request_id: `commerce-daily:${job.id}`,
    owner_id: job.data.ownerId,
    route: 'worker:commerce-daily',
    method: 'JOB',
    execution_class: 'BACKGROUND_HEAVY',
    priority: 'P3',
}, () => processCommerceDailyJob(job)),
    { connection: redisConnection, concurrency: Number(process.env.COMMERCE_WORKER_CONCURRENCY || 3), lockDuration: 30 * 60_000 });

worker.on('failed', (job, error) => console.error(`[COMMERCE-WORKER] ${job?.id} falhou:`, error.message));
worker.on('error', error => console.error('[COMMERCE-WORKER] Infraestrutura:', error));

// O recalculo total e sob demanda: a API apenas publica os lotes e este
// consumidor permanente os processa sem depender de um GitHub Action efemero.
// A fila de importacao de planilhas permanece fora deste worker de proposito.
const pricingWorker = new Worker<PricingBatchJob>('pricing-batch-queue', async job => {
    const { ownerId, items, taxRate } = job.data;
    console.log(`[PRICING-WORKER] Processando ${items.length} itens para ${ownerId}.`);
    await MLPriceService.processRecalculateBatch(ownerId, items, taxRate);
}, {
    connection: redisConnection,
    concurrency: Math.min(2, Math.max(1, Number(process.env.PRICING_WORKER_CONCURRENCY) || 1)),
    lockDuration: 30 * 60_000,
});

pricingWorker.on('completed', job => console.log(`[PRICING-WORKER] ${job.id} concluido.`));
pricingWorker.on('failed', (job, error) => console.error(`[PRICING-WORKER] ${job?.id} falhou:`, error.message));
pricingWorker.on('error', error => console.error('[PRICING-WORKER] Infraestrutura:', error));

let closing = false;
async function shutdown() {
    if (closing) return;
    closing = true;
    await Promise.all([worker.close(), pricingWorker.close()]);
    await closeCommerceDailyQueue();
    redis.disconnect();
}
process.once('SIGTERM', () => void shutdown());
process.once('SIGINT', () => void shutdown());
