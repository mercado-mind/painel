import './config/env';
import { QueueEvents, Worker } from 'bullmq';
import { supabase } from './config/supabase';
import { redis, redisConnection } from './config/redis';
import { closeCommerceDailyQueue, commerceDailyJobId, CommerceDailyJob, getCommerceDailyQueue } from './queues/commerceDailyQueue';
import { COMMERCE_DAILY_CLIENT_QUEUE } from './queues/queueNames';
import { CommerceDailyJobStore } from './services/commerceDailyJobStore';
import { processCommerceDailyJob } from './services/commerceDailyJobProcessor';
import { previousLocalDate } from './utils/commerceDaily';

async function main() {
    const ownerId = String(process.env.COMMERCE_PROD_PILOT_OWNER_ID || '').trim();
    const mlUserId = String(process.env.COMMERCE_PROD_PILOT_ML_USER_ID || '').trim();
    const metricDate = String(process.env.COMMERCE_PROD_PILOT_DATE || '').trim();
    let projectRef = '';
    try { projectRef = new URL(process.env.SUPABASE_URL || '').hostname.split('.')[0]; } catch { /* Reject below. */ }
    if (process.env.COMMERCE_PROD_PILOT_ENABLED !== 'true'
        || process.env.COMMERCE_DEV_PILOT_ENABLED === 'true'
        || projectRef !== 'dhgvskszxuhtbjldbkel'
        || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(ownerId)
        || !/^\d+$/.test(mlUserId)
        || !/^\d{4}-\d{2}-\d{2}$/.test(metricDate)
        || metricDate > previousLocalDate()) {
        throw new Error('Piloto bloqueado: habilitação, projeto PROD, dono, ML user ID ou data inválidos.');
    }

    const { data: tokens, error: tokenError } = await supabase.from('ml_tokens')
        .select('client_name,plano,is_robot_active,ml_user_id,updated_at')
        .eq('owner_id', ownerId).eq('ml_user_id', mlUserId)
        .order('updated_at', { ascending: false }).limit(1);
    if (tokenError) throw tokenError;
    const account = tokens?.[0];
    const plan = String(account?.plano || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
    const { data: role, error: roleError } = await supabase.from('user_roles')
        .select('is_active').eq('role', 'cliente').eq('linked_owner_id', ownerId).eq('is_active', true).limit(1);
    if (roleError) throw roleError;
    if (!account?.is_robot_active || plan !== 'gestao' || !role?.length) {
        throw new Error('Piloto bloqueado: cliente não está ativo, em Gestão e com robô habilitado.');
    }

    const queue = getCommerceDailyQueue();
    const events = new QueueEvents(COMMERCE_DAILY_CLIENT_QUEUE, { connection: redisConnection });
    let worker: Worker<CommerceDailyJob> | undefined;
    const jobId = commerceDailyJobId(ownerId, metricDate);
    try {
        const pending = await queue.getJobCounts('waiting', 'active', 'delayed', 'paused', 'waiting-children');
        if (Object.values(pending).some(count => count > 0)) {
            throw new Error('Fila de produção não está vazia; piloto não consumirá jobs de outros clientes.');
        }
        if (await queue.getJob(jobId)) throw new Error('Job já existe no Redis; piloto não o sobrescreverá.');
        const data: CommerceDailyJob = {
            ownerId, mlUserId, metricDate,
            clientName: String(account.client_name || mlUserId),
            scopes: ['commerce', 'advertising'],
        };
        const state = await CommerceDailyJobStore.ensureQueued(data, jobId);
        if (!state.enqueue) throw new Error('Job já finalizado no banco; escolha outro cliente/data.');
        await events.waitUntilReady();
        const job = await queue.add('collect-client', { ...data, scopes: state.scopes }, { jobId, attempts: 1 });
        worker = new Worker<CommerceDailyJob>(COMMERCE_DAILY_CLIENT_QUEUE, processCommerceDailyJob,
            { connection: redisConnection, concurrency: 1, lockDuration: 30 * 60_000 });
        await job.waitUntilFinished(events, 15 * 60_000);

        const [{ data: record, error: jobError }, { data: metrics, error: metricsError }] = await Promise.all([
            supabase.from('ml_commerce_daily_jobs').select('status,attempts,pending_scopes,last_error')
                .eq('job_id', jobId).single(),
            supabase.from('ml_client_commerce_daily')
                .select('total_revenue,visits,orders,conversion_rate,ads_revenue,ads_investment,collected_at,ads_collected_at')
                .eq('owner_id', ownerId).eq('metric_date', metricDate).single(),
        ]);
        if (jobError || metricsError) throw jobError || metricsError;
        if (record.status !== 'completed' || record.pending_scopes.length !== 0
            || !metrics.collected_at || !metrics.ads_collected_at) {
            throw new Error('Job terminou no Redis, mas métricas/status não foram confirmados no banco.');
        }
        console.log('[COMMERCE-PROD-PILOT] OK', JSON.stringify({ jobId, ...record, metrics }));
    } finally {
        await worker?.close();
        await events.close();
        await closeCommerceDailyQueue();
        redis.disconnect();
    }
}

main().then(() => process.exit(0)).catch(error => {
    console.error('[COMMERCE-PROD-PILOT] FALHA:', error instanceof Error ? error.message : String(error));
    process.exit(1);
});
