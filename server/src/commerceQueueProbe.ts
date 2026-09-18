import './config/env';
import { supabase } from './config/supabase';
import { redis } from './config/redis';
import { closeCommerceDailyQueue, commerceDailyJobId, getCommerceDailyQueue } from './queues/commerceDailyQueue';
import { CommerceDailyJobStore } from './services/commerceDailyJobStore';

async function main() {
    const ownerId = String(process.env.COMMERCE_PROBE_OWNER_ID || '').trim();
    if (!/^[0-9a-f-]{36}$/i.test(ownerId)) throw new Error('COMMERCE_PROBE_OWNER_ID inválido.');
    const metricDate = '2099-01-01';
    const job = { ownerId, mlUserId: 'probe', clientName: 'Commerce Queue Probe', metricDate,
        scopes: ['commerce', 'advertising'] as Array<'commerce' | 'advertising'> };
    const jobId = commerceDailyJobId(ownerId, metricDate);
    const queue = getCommerceDailyQueue();
    try {
        const state = await CommerceDailyJobStore.ensureQueued(job, jobId);
        if (!state.enqueue) throw new Error('Probe anterior não está em estado enfileirável.');
        await queue.add('probe-only', job, { jobId });
        const queued = await queue.getJob(jobId);
        const { data, error } = await supabase.from('ml_commerce_daily_jobs')
            .select('job_id,status,pending_scopes').eq('job_id', jobId).single();
        if (error) throw error;
        if (!queued || data.status !== 'queued' || data.pending_scopes.length !== 2) {
            throw new Error('A fila ou o acompanhamento persistente não confirmou o probe.');
        }
        console.log('[COMMERCE-PROBE] OK', JSON.stringify(data));
        await queued.remove();
        const { data: deleted, error: deleteError } = await supabase.from('ml_commerce_daily_jobs')
            .delete().eq('job_id', jobId).select('id');
        if (deleteError || deleted?.length !== 1) throw deleteError || new Error('Limpeza do probe não confirmada.');
    } finally {
        await closeCommerceDailyQueue();
        redis.disconnect();
    }
}

main().then(() => process.exit(0)).catch(error => {
    console.error('[COMMERCE-PROBE] FALHA', error);
    process.exit(1);
});
