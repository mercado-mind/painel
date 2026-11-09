import './config/env';
import { supabase } from './config/supabase';
import { redis } from './config/redis';
import { closeCommerceDailyQueue, commerceDailyJobId, CommerceDailyJob, getCommerceDailyQueue } from './queues/commerceDailyQueue';
import { INITIAL_COMMERCE_BACKFILL_DAYS } from './services/commerceBackfillPlanner';
import { CommerceDailyJobStore } from './services/commerceDailyJobStore';
import { CommerceAccount, CommerceCoverage, planCommerceJobs } from './services/commerceDailyPlanner';
import { previousLocalDate, rollingDates } from './utils/commerceDaily';

const normalizedPlan = (value: unknown) => String(value || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();

async function eligibleAccounts(ownerId?: string): Promise<CommerceAccount[]> {
    let tokenQuery = supabase.from('ml_tokens')
        .select('owner_id,ml_user_id,client_name,plano,is_robot_active,updated_at')
        .eq('is_robot_active', true).not('ml_user_id', 'is', null).order('updated_at', { ascending: false });
    let roleQuery = supabase.from('user_roles').select('linked_owner_id,is_active')
        .eq('role', 'cliente').eq('is_active', true);
    if (ownerId) {
        tokenQuery = tokenQuery.eq('owner_id', ownerId);
        roleQuery = roleQuery.eq('linked_owner_id', ownerId);
    }
    const [{ data: tokens, error: tokenError }, { data: roles, error: roleError }] = await Promise.all([
        tokenQuery, roleQuery,
    ]);
    if (tokenError) throw tokenError;
    if (roleError) throw roleError;
    const active = new Set((roles || []).map(row => String(row.linked_owner_id)));
    const accounts = new Map<string, CommerceAccount>();
    for (const token of tokens || []) {
        const currentOwnerId = String(token.owner_id);
        if (active.has(currentOwnerId) && normalizedPlan(token.plano) === 'gestao' && !accounts.has(currentOwnerId)) {
            accounts.set(currentOwnerId, token as CommerceAccount);
        }
    }
    return [...accounts.values()];
}


async function existingCoverageByOwner(accounts: CommerceAccount[], endDate: string, days: number) {
    const result = new Map<string, CommerceCoverage>();
    for (const account of accounts) result.set(String(account.owner_id), {
        commerce: new Set(), advertising: new Set(),
    });
    if (!accounts.length) return result;
    const range = rollingDates(endDate, days);
    const { data, error } = await supabase.from('ml_client_commerce_daily')
        .select('owner_id,metric_date,ads_collected_at')
        .in('owner_id', accounts.map(account => account.owner_id))
        .gte('metric_date', range[0]).lte('metric_date', endDate);
    if (error) throw error;
    for (const row of data || []) {
        const coverage = result.get(String(row.owner_id));
        if (!coverage) continue;
        const metricDate = String(row.metric_date);
        coverage.commerce.add(metricDate);
        if (row.ads_collected_at) coverage.advertising.add(metricDate);
    }
    return result;
}

async function enqueueJob(job: CommerceDailyJob, retryFailed: boolean): Promise<boolean> {
    const queue = getCommerceDailyQueue();
    const jobId = commerceDailyJobId(job.ownerId, job.metricDate);
    const state = await CommerceDailyJobStore.ensureQueued(job, jobId, {
        retryFailed,
        // Coverage is derived from the metric table. A completed job may be revived
        // only when that durable result is currently incomplete.
        retryCompleted: true,
    });
    if (!state.enqueue) return false;
    if (state.replaceExisting) {
        const existing = await queue.getJob(jobId);
        if (existing && ['failed', 'completed'].includes(await existing.getState())) await existing.remove();
    }
    await queue.add('collect-client', { ...job, scopes: state.scopes }, { jobId });
    return true;
}

async function dispatchMissingDates(
    accounts: CommerceAccount[],
    endDate: string,
    days: number,
    dailyTarget?: string,
): Promise<number> {
    const coverage = await existingCoverageByOwner(accounts, endDate, days);
    let enqueued = 0;
    for (const account of accounts) {
        const accountCoverage = coverage.get(String(account.owner_id)) || {
            commerce: new Set<string>(), advertising: new Set<string>(),
        };
        for (const job of planCommerceJobs(account, endDate, days, accountCoverage, dailyTarget)) {
            if (await enqueueJob(job, true)) enqueued += 1;
        }
    }
    return enqueued;
}

export async function dispatchCommerceInitialBackfill(
    ownerId: string,
    endDate = previousLocalDate(),
): Promise<number> {
    const accounts = await eligibleAccounts(ownerId);
    if (accounts.length !== 1) return 0;
    const count = await dispatchMissingDates(accounts, endDate, INITIAL_COMMERCE_BACKFILL_DAYS);
    console.log(`[COMMERCE-BACKFILL-DISPATCH] ${count} dia(s) ausentes enfileirados para ${ownerId}.`);
    return count;
}

/**
 * Dias específicos de um cliente (ex.: tela Evolução do cliente pedindo os dias que faltam do período aberto).
 * Mesmo caminho da coleta inicial e da diária: mesma fila, mesmo registro em ml_commerce_daily_jobs e mesmo id
 * por cliente+dia (não duplica). Dia que já falhou não é refeito aqui: a coleta diária cuida dos últimos 30 dias.
 * Só para quem está na coleta (plano Gestão, robô ativo, acesso ativo).
 */
export async function dispatchCommerceDates(
    ownerId: string,
    days: Array<{ date: string; scopes: CommerceDailyJob['scopes'] }>,
): Promise<{ eligible: boolean; queued: number }> {
    const accounts = await eligibleAccounts(ownerId);
    if (accounts.length !== 1) return { eligible: false, queued: 0 };
    const account = accounts[0];
    let queued = 0;
    for (const day of days) {
        if (!day.scopes.length) continue;
        const job: CommerceDailyJob = {
            ownerId: String(account.owner_id),
            mlUserId: String(account.ml_user_id),
            clientName: String(account.client_name || account.ml_user_id),
            metricDate: day.date,
            scopes: day.scopes,
            commerceReconciliationDays: 1,
            adsReconciliationDays: 1,
        };
        if (await enqueueJob(job, false)) queued += 1;
    }
    if (queued) console.log(`[COMMERCE-DATES-DISPATCH] ${queued} dia(s) enfileirados para ${ownerId}.`);
    return { eligible: true, queued };
}

export async function dispatchCommerceDaily(metricDate = process.env.COMMERCE_TARGET_DATE || previousLocalDate()) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(metricDate)) throw new Error('Data deve usar YYYY-MM-DD.');
    const accounts = await eligibleAccounts();
    const count = await dispatchMissingDates(accounts, metricDate, INITIAL_COMMERCE_BACKFILL_DAYS, metricDate);
    console.log(`[COMMERCE-DISPATCH] ${accounts.length} clientes verificados; ${count} dia(s) ausentes enfileirados até ${metricDate}.`);
    return count;
}

if (require.main === module) {
    dispatchCommerceDaily().then(async () => {
        await closeCommerceDailyQueue(); redis.disconnect(); process.exit(0);
    }).catch(async error => {
        console.error('[COMMERCE-DISPATCH] Falha:', error); await closeCommerceDailyQueue(); redis.disconnect(); process.exit(1);
    });
}
