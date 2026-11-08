import './config/env';
import { Worker } from 'bullmq';
import { redis, redisConnection } from './config/redis';
import { CommerceDailyJob, closeCommerceDailyQueue } from './queues/commerceDailyQueue';
import { COMMERCE_DAILY_CLIENT_QUEUE } from './queues/queueNames';
import { LISTING_SYNC_QUEUE, closeListingSyncQueue } from './queues/listingSyncQueue';
import {
    LISTING_PERSISTENCE_QUEUE,
    ListingPersistenceJob,
    closeListingPersistenceQueue,
} from './queues/listingPersistenceQueue';
import { processCommerceDailyJob } from './services/commerceDailyJobProcessor';
import { ListingSyncJobService } from './services/listingSyncJobService';
import { ListingPersistenceService } from './services/listingPersistenceService';
import { MLPriceService } from './services/mlPriceService';
import { CLICKUP_WEBHOOK_QUEUE } from './queues/clickupWebhookQueue';
import { ClickUpWebhookJob, ClickUpWebhookJobService } from './services/clickupWebhookJobService';
import { installAxiosObservability, runWithObservabilityContext } from './utils/observability';
import { scheduleCommentWebhookSetupOnBoot } from './services/clickupWebhookCommentSetupRuntime';
import { PROMOTION_TRANSFER_QUEUE } from './queues/promotionTransferQueue';
import { PromotionTransferJobData } from './ml/jobs/promotionTransferJob';
import { PromotionTransferJobService } from './services/promotionTransferJobService';
import { CLIENT_EVOLUTION_QUEUE, ClientEvolutionJob, closeClientEvolutionQueue, enqueueClientEvolution, getClientEvolutionQueue } from './queues/clientEvolutionQueue';
import { ClientEvolutionService } from './services/clientEvolutionService';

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

// A sincronizacao solicitada pelo painel precisa de um consumidor permanente.
// Mantemos fila e concorrencia separadas para ela nao bloquear metricas diarias.
const listingsWorker = new Worker(LISTING_SYNC_QUEUE, async job => {
    console.log(`[LISTINGS-WORKER] Processando ${job.data.syncJobId} para ${job.data.ownerId}.`);
    await ListingSyncJobService.process(job.data);
}, {
    connection: redisConnection,
    concurrency: Math.min(3, Math.max(1, Number(process.env.LISTINGS_WORKER_CONCURRENCY) || 2)),
    lockDuration: 30 * 60_000,
});

listingsWorker.on('completed', job => console.log(`[LISTINGS-WORKER] ${job.id} concluido.`));
listingsWorker.on('failed', async (job, error) => {
    console.error(`[LISTINGS-WORKER] ${job?.id} falhou:`, error.message);
    const attempts = Number(job?.opts?.attempts || 1);
    if (job && job.attemptsMade >= attempts) {
        await ListingSyncJobService.markFailed(job.data.syncJobId, job.data.ownerId, error.message)
            .catch(markError => console.error('[LISTINGS-WORKER] Falha ao persistir erro final:', markError.message));
    }
});
listingsWorker.on('error', error => console.error('[LISTINGS-WORKER] Infraestrutura:', error));
console.log(`[LISTINGS-WORKER] Fila ${LISTING_SYNC_QUEUE} ativa com concorrência ${Math.min(3, Math.max(1, Number(process.env.LISTINGS_WORKER_CONCURRENCY) || 2))}.`);

const persistenceWorker = new Worker<ListingPersistenceJob>(LISTING_PERSISTENCE_QUEUE, async job => {
    await ListingPersistenceService.persist(job.data.row);
}, {
    connection: redisConnection,
    concurrency: 2,
    lockDuration: 5 * 60_000,
});

persistenceWorker.on('completed', job => console.log(`[LISTING-PERSISTENCE] ${job.data.row.item_id} confirmado no banco.`));
persistenceWorker.on('failed', (job, error) => console.error(`[LISTING-PERSISTENCE] ${job?.data.row.item_id} falhou:`, error.message));
persistenceWorker.on('error', error => console.error('[LISTING-PERSISTENCE] Infraestrutura:', error));
console.log(`[LISTING-PERSISTENCE] Fila ${LISTING_PERSISTENCE_QUEUE} ativa.`);

// Os webhooks do ClickUp chegam pela API, mas precisam de um consumidor
// permanente para reconciliar a tarefa, invalidar o cache operacional e emitir
// o evento Realtime. A concorrencia e o rate limit sao independentes para que
// um backlog nao gere uma rajada de requisicoes nem interfira nas demais filas.
const clickupWebhookConcurrency = Math.min(
    2,
    Math.max(1, Number(process.env.CLICKUP_WEBHOOK_CONCURRENCY) || 1),
);
const clickupWebhookRateLimit = Math.min(
    60,
    Math.max(1, Number(process.env.CLICKUP_WEBHOOK_RATE_LIMIT_PER_MINUTE) || 30),
);
const clickupWebhookWorker = new Worker<ClickUpWebhookJob>(CLICKUP_WEBHOOK_QUEUE, async job => {
    console.log(`[CLICKUP-WEBHOOK] Processando ${job.data.event} / ${job.data.taskId}.`);
    await ClickUpWebhookJobService.process(job.data);
}, {
    connection: redisConnection,
    concurrency: clickupWebhookConcurrency,
    limiter: {
        max: clickupWebhookRateLimit,
        duration: 60_000,
    },
    lockDuration: 5 * 60_000,
});

// Confere/acrescenta os eventos de comentário no webhook (nunca derruba o boot).
scheduleCommentWebhookSetupOnBoot();
clickupWebhookWorker.on('completed', job => console.log(`[CLICKUP-WEBHOOK] ${job.id} concluido.`));
clickupWebhookWorker.on('failed', (job, error) => {
    console.error(`[CLICKUP-WEBHOOK] ${job?.id} falhou:`, error.message);
});
clickupWebhookWorker.on('error', error => console.error('[CLICKUP-WEBHOOK] Infraestrutura:', error));
console.log(
    `[CLICKUP-WEBHOOK] Fila ${CLICKUP_WEBHOOK_QUEUE} ativa com concorrencia `
    + `${clickupWebhookConcurrency} e limite de ${clickupWebhookRateLimit}/min.`,
);

// A transferencia de campanhas da Central de Promocoes so roda no worker.ts
// (modo background), que nao existe em producao. Sem este consumidor os jobs
// ficavam em "queued" para sempre e o painel nunca concluia a analise.
const promotionTransferConcurrency = Math.min(
    4,
    Math.max(1, Number(process.env.PROMOTION_TRANSFER_CONCURRENCY) || 2),
);
const promotionTransferWorker = new Worker<PromotionTransferJobData>(PROMOTION_TRANSFER_QUEUE, async job => {
    console.log(`[PROMOTION-TRANSFER] Processando ${job.data.transferJobId}.`);
    await PromotionTransferJobService.process(job.data);
}, {
    connection: redisConnection,
    concurrency: promotionTransferConcurrency,
    lockDuration: 30 * 60_000,
});

promotionTransferWorker.on('completed', job => console.log(`[PROMOTION-TRANSFER] ${job.id} concluido.`));
promotionTransferWorker.on('failed', async (job, error) => {
    console.error(`[PROMOTION-TRANSFER] ${job?.id} falhou:`, error.message);
    if (job && job.attemptsMade >= Number(job.opts?.attempts || 1)) {
        await PromotionTransferJobService.markFailed(job.data.transferJobId, error.message)
            .catch(persistError => console.error('[PROMOTION-TRANSFER] Falha ao gravar erro:', persistError.message));
    }
});
promotionTransferWorker.on('error', error => console.error('[PROMOTION-TRANSFER] Infraestrutura:', error));
console.log(
    `[PROMOTION-TRANSFER] Fila ${PROMOTION_TRANSFER_QUEUE} ativa com concorrencia ${promotionTransferConcurrency}.`,
);

// Evolução do cliente: fila própria do "antes", uma tarefa por vez (não disputa com as outras filas).
const evolutionWorker = new Worker<ClientEvolutionJob | { sweep: true }>(CLIENT_EVOLUTION_QUEUE, async job => {
    if ('sweep' in job.data) {
        // Varredura diária: todo cliente conectado ganha o registro do "antes"; os que ainda coletam voltam para a fila.
        const clients = await ClientEvolutionService.clients();
        let queued = 0;
        for (const client of clients) {
            const row = await ClientEvolutionService.ensureBaseline(client.ownerId).catch(() => null);
            if (row?.status === 'pending') { await enqueueClientEvolution(client.ownerId, 'sweep'); queued += 1; }
        }
        console.log(`[EVOLUCAO] Varredura: ${clients.length} clientes, ${queued} na fila.`);
        return;
    }
    const result = await ClientEvolutionService.runBaseline(job.data.ownerId);
    console.log(`[EVOLUCAO] ${job.data.ownerId} (${job.data.reason}):`, result);
}, { connection: redisConnection, concurrency: 1, lockDuration: 30 * 60_000 });
evolutionWorker.on('failed', (job, error) => console.error(`[EVOLUCAO] ${job?.id} falhou:`, error.message));
evolutionWorker.on('error', error => console.error('[EVOLUCAO] Infraestrutura:', error));
void getClientEvolutionQueue().upsertJobScheduler('client-evolution-sweep-v1', { pattern: '17 6 * * *', tz: 'America/Sao_Paulo' }, { name: 'sweep', data: { sweep: true } as any })
    .then(() => console.log(`[EVOLUCAO] Fila ${CLIENT_EVOLUTION_QUEUE} ativa; varredura diária às 06:17.`))
    .catch(error => console.error('[EVOLUCAO] Não foi possível agendar a varredura:', error.message));

async function recoverListingJobs() {
    const result = await ListingSyncJobService.recoverPendingJobs();
    if (result.recovered || result.failed) console.log('[LISTINGS-RECOVERY]', result);
}

void recoverListingJobs().catch(error => console.error('[LISTINGS-RECOVERY] Inicializacao:', error.message));
const recoveryTimer = setInterval(() => {
    void recoverListingJobs().catch(error => console.error('[LISTINGS-RECOVERY] Periodico:', error.message));
}, 5 * 60_000);
recoveryTimer.unref();

let closing = false;
async function shutdown() {
    if (closing) return;
    closing = true;
    clearInterval(recoveryTimer);
    await Promise.all([
        worker.close(),
        pricingWorker.close(),
        listingsWorker.close(),
        persistenceWorker.close(),
        clickupWebhookWorker.close(),
        promotionTransferWorker.close(),
        evolutionWorker.close(),
    ]);
    await Promise.all([closeCommerceDailyQueue(), closeListingSyncQueue(), closeListingPersistenceQueue(), closeClientEvolutionQueue()]);
    redis.disconnect();
}
process.once('SIGTERM', () => void shutdown());
process.once('SIGINT', () => void shutdown());
