import './config/env';
import { supabase } from './config/supabase';
import { redis } from './config/redis';
import { closeCommerceDailyQueue, commerceDailyJobId, getCommerceDailyQueue } from './queues/commerceDailyQueue';
import { previousLocalDate } from './utils/commerceDaily';
import { CommerceDailyJobStore } from './services/commerceDailyJobStore';

export async function dispatchCommerceDaily(metricDate = process.env.COMMERCE_TARGET_DATE || previousLocalDate()) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(metricDate)) throw new Error('Data deve usar YYYY-MM-DD.');
    const [{ data: tokens, error: tokenError }, { data: roles, error: roleError }] = await Promise.all([
        supabase.from('ml_tokens').select('owner_id,ml_user_id,client_name,plano,is_robot_active,updated_at')
            .eq('is_robot_active', true).order('updated_at', { ascending: false }),
        supabase.from('user_roles').select('linked_owner_id,is_active').eq('role', 'cliente').eq('is_active', true),
    ]);
    if (tokenError) throw tokenError;
    if (roleError) throw roleError;
    const active = new Set((roles || []).map(row => String(row.linked_owner_id)));
    const accounts = new Map<string, any>();
    for (const token of tokens || []) {
        const ownerId = String(token.owner_id);
        const plan = String(token.plano || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
        if (active.has(ownerId) && plan === 'gestao' && !accounts.has(ownerId)) accounts.set(ownerId, token);
    }
    const queue = getCommerceDailyQueue();
    for (const account of accounts.values()) {
        const job = {
            ownerId: String(account.owner_id), mlUserId: String(account.ml_user_id),
            clientName: String(account.client_name || account.ml_user_id), metricDate,
            scopes: ['commerce', 'advertising'] as Array<'commerce' | 'advertising'>,
        };
        const jobId = commerceDailyJobId(job.ownerId, metricDate);
        const state = await CommerceDailyJobStore.ensureQueued(job, jobId);
        if (!state.enqueue) continue;
        await queue.add('collect-client', { ...job, scopes: state.scopes }, { jobId });
    }
    console.log(`[COMMERCE-DISPATCH] ${accounts.size} clientes enfileirados para ${metricDate}.`);
    return accounts.size;
}

if (require.main === module) {
    dispatchCommerceDaily().then(async () => {
        await closeCommerceDailyQueue(); redis.disconnect(); process.exit(0);
    }).catch(async error => {
        console.error('[COMMERCE-DISPATCH] Falha:', error); await closeCommerceDailyQueue(); redis.disconnect(); process.exit(1);
    });
}
