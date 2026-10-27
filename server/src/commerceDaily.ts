import './config/env';
import { supabase } from './config/supabase';
import { redis } from './config/redis';
import { MLTokenService } from './services/mlTokenService';
import { MLMetricsService } from './services/mlMetricsService';
import { CommerceDailyJobStore } from './services/commerceDailyJobStore';
import { previousLocalDate, rollingDates, sameCommerceResult } from './utils/commerceDaily';

const PRODUCTION_PROJECT_REF = 'dhgvskszxuhtbjldbkel';
const DEVELOPMENT_PROJECT_REF = 'xixiqxoxrhgmwarczrfb';
const MAX_VALIDATION_ATTEMPTS = 3;
const ADS_RECONCILIATION_DAYS = 14;
const COMMERCE_RECONCILIATION_DAYS = 14;
type CommerceResult = Awaited<ReturnType<typeof MLMetricsService.getCommerceDailyPerformance>>;
export type CommerceScope = 'commerce' | 'advertising';
export type CommerceFailure = { client: string; mlUserId: string; scope: CommerceScope; error: string };

export class CommerceDailyRunError extends Error {
    constructor(public readonly failures: CommerceFailure[]) {
        super(`Coleta incompleta: ${failures.map(item => `${item.client}/${item.scope}: ${item.error}`).join('; ')}`);
        this.name = 'CommerceDailyRunError';
    }
}

const projectRef = () => {
    try { return new URL(process.env.SUPABASE_URL || '').hostname.split('.')[0] || ''; }
    catch { return ''; }
};

const wait = (milliseconds: number) => new Promise(resolve => setTimeout(resolve, milliseconds));

async function collectStableDay(accessToken: string, mlUserId: string, metricDate: string): Promise<CommerceResult> {
    for (let attempt = 1; attempt <= MAX_VALIDATION_ATTEMPTS; attempt += 1) {
        const collected = await MLMetricsService.getCommerceDailyPerformance(accessToken, mlUserId, metricDate);
        const validation = await MLMetricsService.getCommerceDailyPerformance(accessToken, mlUserId, metricDate);
        if (sameCommerceResult(collected, validation)) return validation;
        console.warn(`[COMMERCE-DAILY] ${mlUserId}: divergencia na tentativa ${attempt}/${MAX_VALIDATION_ATTEMPTS}.`);
        if (attempt < MAX_VALIDATION_ATTEMPTS) await wait(attempt * 2_000);
    }
    throw new Error('O retorno do Mercado Livre permaneceu instavel apos tres validacoes.');
}

export async function eligibleAccounts(ownerId?: string) {
    let tokensQuery = supabase.from('ml_tokens')
        .select('owner_id,ml_user_id,client_name,plano,is_robot_active,updated_at')
        .eq('is_robot_active', true).order('updated_at', { ascending: false });
    let rolesQuery = supabase.from('user_roles')
        .select('linked_owner_id,is_active').eq('role', 'cliente').eq('is_active', true);
    if (ownerId) {
        tokensQuery = tokensQuery.eq('owner_id', ownerId);
        rolesQuery = rolesQuery.eq('linked_owner_id', ownerId);
    }
    const [{ data: tokens, error: tokenError }, { data: roles, error: roleError }] = await Promise.all([
        tokensQuery, rolesQuery,
    ]);
    if (tokenError) throw tokenError;
    if (roleError) throw roleError;
    const activeOwners = new Set((roles || []).map(role => String(role.linked_owner_id)));
    const unique = new Map<string, NonNullable<typeof tokens>[number]>();
    for (const token of tokens || []) {
        const ownerId = String(token.owner_id);
        const plan = String(token.plano || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
        if (!unique.has(ownerId) && activeOwners.has(ownerId) && plan === 'gestao') unique.set(ownerId, token);
    }
    return [...unique.values()].sort((a, b) => String(a.client_name || '').localeCompare(String(b.client_name || ''), 'pt-BR'));
}

export async function runCommerceDaily(options: {
    metricDate?: string;
    client?: string;
    ownerId?: string;
    scopes?: CommerceScope[];
    throwOnFailure?: boolean;
    devPilot?: boolean;
    commerceReconciliationDays?: number;
    adsReconciliationDays?: number;
} = {}): Promise<number> {
    const metricDate = options.metricDate || process.env.COMMERCE_TARGET_DATE || previousLocalDate();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(metricDate)) throw new Error('COMMERCE_TARGET_DATE deve usar YYYY-MM-DD.');
    const requestedClient = String(options.client || process.env.COMMERCE_CLIENT || '').trim().toLowerCase();
    if (options.devPilot) {
        if (projectRef() !== DEVELOPMENT_PROJECT_REF
            || !options.ownerId
            || !/^\d+$/.test(requestedClient)
            || options.ownerId !== process.env.COMMERCE_DEV_PILOT_OWNER_ID
            || metricDate !== process.env.COMMERCE_DEV_PILOT_DATE) {
            throw new Error('Piloto DEV bloqueado: projeto, dono, cliente ou data fora do escopo explícito.');
        }
    } else if (projectRef() !== PRODUCTION_PROJECT_REF) {
        throw new Error(`Execucao bloqueada: o coletor diario aceita somente producao (${PRODUCTION_PROJECT_REF}).`);
    }
    const eligible = await eligibleAccounts(options.ownerId);
    const accounts = requestedClient
        ? eligible.filter(account => String(account.ml_user_id) === requestedClient || (!options.ownerId && String(account.client_name || '').toLowerCase().includes(requestedClient)))
        : eligible;
    if ((requestedClient || options.ownerId) && accounts.length !== 1) throw new Error(`Cliente ${requestedClient || options.ownerId} não encontrado ou não elegível.`);
    console.log(`[COMMERCE-DAILY] ${accounts.length} clientes elegiveis para ${metricDate}.`);
    const scopes = new Set<CommerceScope>(options.scopes?.length ? options.scopes : ['commerce', 'advertising']);
    const requestedAdsReconciliationDays = Math.min(
        ADS_RECONCILIATION_DAYS,
        Math.max(1, Number(options.adsReconciliationDays) || ADS_RECONCILIATION_DAYS),
    );
    const requestedCommerceReconciliationDays = Math.min(
        COMMERCE_RECONCILIATION_DAYS,
        Math.max(1, Number(options.commerceReconciliationDays) || COMMERCE_RECONCILIATION_DAYS),
    );
    const completed: string[] = [];
    const adsCompleted: string[] = [];
    const failures: CommerceFailure[] = [];
    for (const account of accounts) {
        const name = String(account.client_name || account.ml_user_id);
        let accessToken = '';
        let mlUserId = String(account.ml_user_id);
        if (scopes.has('commerce')) try {
            const token = await MLTokenService.getValidAccessToken(account.owner_id, account.owner_id);
            accessToken = token.accessToken;
            mlUserId = token.mlUserId;
            const commerceDates = rollingDates(metricDate, requestedCommerceReconciliationDays);
            for (const commerceDate of commerceDates) {
                const result = await collectStableDay(accessToken, mlUserId, commerceDate);
                const now = new Date().toISOString();
                const { error } = await supabase.from('ml_client_commerce_daily').upsert({
                    owner_id: account.owner_id, ml_user_id: mlUserId, metric_date: commerceDate,
                    total_revenue: result.revenue, visits: result.visits, orders: result.orders,
                    conversion_rate: result.conversion_rate, source_version: 'commerce_daily_v2_reconciled',
                    audit_data: { ...result.audit, independently_validated: true }, collected_at: now, updated_at: now,
                }, { onConflict: 'owner_id,metric_date' });
                if (error) throw error;
                await CommerceDailyJobStore.markReconciledScope(String(account.owner_id), commerceDate, 'commerce');
            }
            completed.push(mlUserId);
            console.log(`[COMMERCE-DAILY] OK ${name} (${mlUserId}): ${commerceDates.length} dia(s) reconciliado(s).`);
        } catch (error: any) {
            const message = error?.response?.data?.error_description || error?.response?.data?.message || error?.message || String(error);
            failures.push({ client: name, mlUserId, scope: 'commerce', error: message });
            console.error(`[COMMERCE-DAILY] FALHA ${name} (${account.ml_user_id}): ${message}`);
        }

        if (scopes.has('advertising')) try {
            if (!accessToken) {
                const token = await MLTokenService.getValidAccessToken(account.owner_id, account.owner_id);
                accessToken = token.accessToken;
                mlUserId = token.mlUserId;
            }
            const reconciliationDays = requestedAdsReconciliationDays;
            const reconciliationDates = rollingDates(metricDate, reconciliationDays);
            const { data: existingRows, error: existingRowsError } = await supabase.from('ml_client_commerce_daily')
                .select('metric_date').eq('owner_id', account.owner_id)
                .gte('metric_date', reconciliationDates[0]).lte('metric_date', reconciliationDates.at(-1)!);
            if (existingRowsError) throw existingRowsError;
            const existingDates = new Set((existingRows || []).map(row => String(row.metric_date)));
            let reconciledDays = 0;
            for (const adsDate of reconciliationDates) {
                if (!existingDates.has(adsDate)) continue;
                const ads = await MLMetricsService.getAdsDailyPerformance(accessToken, adsDate);
                const now = new Date().toISOString();
                const { data: updated, error } = await supabase.from('ml_client_commerce_daily').update({
                    ads_revenue: ads.ads_revenue, ads_investment: ads.ads_investment,
                    roas: ads.roas, tacos: ads.tacos, ads_organic_revenue: ads.organic_revenue,
                    ads_source_version: 'product_ads_ad_groups_v1', ads_audit_data: ads.audit,
                    ads_collected_at: now, updated_at: now,
                }).eq('owner_id', account.owner_id).eq('metric_date', adsDate).select('id');
                if (error) throw error;
                if (!updated?.length) throw new Error(`Linha comercial ausente para ${adsDate}.`);
                await CommerceDailyJobStore.markReconciledScope(String(account.owner_id), adsDate, 'advertising');
                reconciledDays += 1;
            }
            adsCompleted.push(mlUserId);
            console.log(`[ADS-DAILY] OK ${name} (${mlUserId}): ${reconciledDays}/${reconciliationDays} dias existentes reconciliados.`);
        } catch (error: any) {
            const message = error?.response?.data?.error_description || error?.response?.data?.message || error?.message || String(error);
            failures.push({ client: name, mlUserId, scope: 'advertising', error: message });
            console.error(`[ADS-DAILY] FALHA ${name} (${mlUserId}): ${message}`);
        }
    }
    console.log('[COMMERCE-DAILY] RESUMO', JSON.stringify({
        metricDate, eligible: accounts.length, commerceCompleted: completed.length,
        commerceReconciliationDays: scopes.has('commerce') ? requestedCommerceReconciliationDays : 0,
        adsCompleted: adsCompleted.length,
        adsReconciliationDays: scopes.has('advertising') ? requestedAdsReconciliationDays : 0,
        failures,
    }));
    if (failures.length && options.throwOnFailure) throw new CommerceDailyRunError(failures);
    return failures.length ? 1 : 0;
}

if (require.main === module) {
    runCommerceDaily().then(exitCode => { redis.disconnect(); process.exit(exitCode); }).catch(error => {
        console.error('[COMMERCE-DAILY] Falha fatal:', error?.message || error);
        redis.disconnect();
        process.exit(1);
    });
}
