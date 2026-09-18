import './config/env';
import { QueueEvents, Worker } from 'bullmq';
import { supabase } from './config/supabase';
import { redis, redisConnection } from './config/redis';
import { closeCommerceDailyQueue, commerceDailyJobId, getCommerceDailyQueue, CommerceDailyJob } from './queues/commerceDailyQueue';
import { COMMERCE_DAILY_CLIENT_QUEUE } from './queues/queueNames';
import { CommerceDailyJobStore } from './services/commerceDailyJobStore';
import { processCommerceDailyJob } from './services/commerceDailyJobProcessor';

async function main() {
    const ownerId = String(process.env.COMMERCE_DEV_PILOT_OWNER_ID || '');
    const mlUserId = String(process.env.COMMERCE_DEV_PILOT_ML_USER_ID || '');
    const metricDate = String(process.env.COMMERCE_DEV_PILOT_DATE || '');
    if (new URL(process.env.SUPABASE_URL || '').hostname.split('.')[0] !== 'xixiqxoxrhgmwarczrfb'
        || !/^[0-9a-f-]{36}$/i.test(ownerId) || !/^\d+$/.test(mlUserId)
        || !/^\d{4}-\d{2}-\d{2}$/.test(metricDate)) {
        throw new Error('Piloto de fila restrito ao DEV com dono, ML user ID e data explícitos.');
    }
    process.env.COMMERCE_DEV_PILOT_ENABLED = 'true';
    const queue = getCommerceDailyQueue();
    const events = new QueueEvents(COMMERCE_DAILY_CLIENT_QUEUE, { connection: redisConnection });
    let worker: Worker<CommerceDailyJob> | undefined;
    const jobId = commerceDailyJobId(ownerId, metricDate);
    try {
        const pending = await queue.getJobCounts('waiting', 'active', 'delayed');
        if (Object.values(pending).some(count => count > 0)) {
            throw new Error('Fila DEV não está vazia; piloto não consumirá jobs de outros clientes.');
        }
        const data: CommerceDailyJob = {
            ownerId, mlUserId, metricDate, clientName: 'João — piloto controlado',
            scopes: ['commerce', 'advertising'],
        };
        const state = await CommerceDailyJobStore.ensureQueued(data, jobId);
        if (!state.enqueue) throw new Error('Job já finalizado; escolha outra data para o piloto.');
        await events.waitUntilReady();
        const job = await queue.add('collect-client', { ...data, scopes: state.scopes }, { jobId });
        worker = new Worker<CommerceDailyJob>(COMMERCE_DAILY_CLIENT_QUEUE, processCommerceDailyJob,
            { connection: redisConnection, concurrency: 1, lockDuration: 30 * 60_000 });
        await job.waitUntilFinished(events, 10 * 60_000);
        const { data: record, error } = await supabase.from('ml_commerce_daily_jobs')
            .select('status,attempts,pending_scopes,last_error').eq('job_id', jobId).single();
        if (error || record.status !== 'completed' || record.pending_scopes.length !== 0) {
            throw error || new Error('Job concluído no Redis, mas status não confirmado no banco.');
        }
        console.log('[COMMERCE-QUEUE-PILOT] OK', JSON.stringify({ jobId, ...record }));
    } finally {
        await worker?.close();
        await events.close();
        await closeCommerceDailyQueue();
        redis.disconnect();
    }
}

main().then(() => process.exit(0)).catch(error => {
    console.error('[COMMERCE-QUEUE-PILOT] FALHA:', error instanceof Error ? error.message : String(error));
    process.exit(1);
});
