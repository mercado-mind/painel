import './config/env';
import { Queue, Worker } from 'bullmq';
import { redis, redisConnection } from './config/redis';
import { dispatchCommerceDaily } from './commerceDailyDispatcher';
import { runWeeklyItemSnapshot } from './weeklyItemSnapshot';
import { COMMERCE_DAILY_SCHEDULER_QUEUE } from './queues/queueNames';
import { nextCommerceSchedule, previousLocalDate } from './utils/commerceDaily';

const schedulerQueue = new Queue(COMMERCE_DAILY_SCHEDULER_QUEUE, { connection: redisConnection });
const schedulerId = 'commerce-daily-1027-sao-paulo-v1';
// Fase 2 do relatório semanal: segunda e terça 02:30, antes das tarefas das 14h.
const weeklySnapshotSchedulerId = 'weekly-item-snapshot-mon-tue-0230-sao-paulo-v1';
const weeklySnapshotEnabled = process.env.WEEKLY_ITEM_SNAPSHOT_ENABLED === 'true';

async function registerSchedule() {
    await schedulerQueue.upsertJobScheduler(
        schedulerId,
        { pattern: '27 10 * * *', tz: 'America/Sao_Paulo', startDate: nextCommerceSchedule() },
        { name: 'dispatch-commerce-daily', data: {}, opts: {
            attempts: 5, backoff: { type: 'exponential', delay: 60_000 },
        } },
    );
    console.log('[COMMERCE-SCHEDULER] Agenda diária registrada para 10:27 America/Sao_Paulo.');
    if (!weeklySnapshotEnabled) {
        await schedulerQueue.removeJobScheduler(weeklySnapshotSchedulerId);
        return;
    }
    await schedulerQueue.upsertJobScheduler(
        weeklySnapshotSchedulerId,
        { pattern: '30 2 * * 1,2', tz: 'America/Sao_Paulo', startDate: new Date(Date.now() + 60_000) },
        { name: 'weekly-item-snapshot', data: {}, opts: {
            attempts: 3, backoff: { type: 'exponential', delay: 300_000 },
        } },
    );
    console.log('[COMMERCE-SCHEDULER] Foto semanal por item registrada para seg/ter 02:30 America/Sao_Paulo.');
}

const worker = new Worker<{ metricDate?: string }>(COMMERCE_DAILY_SCHEDULER_QUEUE, async job => {
    if (job.name === 'weekly-item-snapshot') {
        if (await runWeeklyItemSnapshot()) throw new Error('Foto semanal por item incompleta (ver RESUMO).');
        return;
    }
    const metricDate = job.data.metricDate || previousLocalDate();
    if (!job.data.metricDate) await job.updateData({ metricDate });
    const count = await dispatchCommerceDaily(metricDate);
    console.log(`[COMMERCE-SCHEDULER] ${count} dia(s) ausentes distribuídos até ${metricDate}.`);
}, { connection: redisConnection, concurrency: 1 });

worker.on('failed', (job, error) => console.error(`[COMMERCE-SCHEDULER] ${job?.id} falhou:`, error));
worker.on('error', error => console.error('[COMMERCE-SCHEDULER] Infraestrutura:', error));

let closing = false;
async function shutdown() {
    if (closing) return;
    closing = true;
    await worker.close();
    await schedulerQueue.close();
    redis.disconnect();
}

registerSchedule().catch(async error => {
    console.error('[COMMERCE-SCHEDULER] Não foi possível registrar a agenda:', error);
    await shutdown();
    process.exit(1);
});
process.once('SIGTERM', () => void shutdown());
process.once('SIGINT', () => void shutdown());
