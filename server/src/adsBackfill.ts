import { supabase } from './config/supabase';
import { MLTokenService } from './services/mlTokenService';
import { MLMetricsService } from './services/mlMetricsService';

const DEV_PROJECT_REF = 'xixiqxoxrhgmwarczrfb';
const PRODUCTION_PROJECT_REF = 'dhgvskszxuhtbjldbkel';

const projectRef = () => {
    try { return new URL(process.env.SUPABASE_URL || '').hostname.split('.')[0] || ''; }
    catch { return ''; }
};
const isManagementPlan = (value: unknown) => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase() === 'gestao';

async function main() {
    const targetProject = projectRef();
    const productionAllowed = process.env.ADS_ALLOW_PRODUCTION === 'true';
    if (targetProject !== DEV_PROJECT_REF && !(targetProject === PRODUCTION_PROJECT_REF && productionAllowed)) {
        throw new Error(`Execucao bloqueada para o projeto ${targetProject || 'desconhecido'}. Use DEV ou confirme explicitamente a producao.`);
    }

    const { data: metricRows, error: metricError } = await supabase.from('ml_client_commerce_daily')
        .select('owner_id,metric_date').order('metric_date', { ascending: true }).limit(5000);
    if (metricError) throw metricError;
    const ownerIds = [...new Set((metricRows || []).map(row => String(row.owner_id)))];
    if (!ownerIds.length) throw new Error('Nenhum cliente com metricas comerciais para complementar.');

    const [{ data: tokens, error: tokenError }, { data: roles, error: roleError }] = await Promise.all([
        supabase.from('ml_tokens').select('owner_id,ml_user_id,client_name,plano,updated_at').in('owner_id', ownerIds).order('updated_at', { ascending: false }),
        supabase.from('user_roles').select('linked_owner_id,is_active').in('linked_owner_id', ownerIds).eq('role', 'cliente'),
    ]);
    if (tokenError) throw tokenError;
    if (roleError) throw roleError;
    const activeOwners = new Set((roles || []).filter(role => role.is_active).map(role => String(role.linked_owner_id)));
    const accounts = new Map<string, any>();
    for (const token of tokens || []) {
        const ownerId = String(token.owner_id);
        if (!accounts.has(ownerId) && activeOwners.has(ownerId) && isManagementPlan(token.plano)) accounts.set(ownerId, token);
    }
    const requestedClient = String(process.env.ADS_CLIENT || '').trim().toLocaleLowerCase('pt-BR');
    const selected = [...accounts.values()].filter(account => !requestedClient
        || String(account.client_name || '').toLocaleLowerCase('pt-BR').includes(requestedClient)
        || String(account.ml_user_id) === requestedClient);
    if (!selected.length) throw new Error('Nenhum cliente ativo do plano Gestao corresponde ao filtro.');

    let completed = 0;
    let failures = 0;
    for (const account of selected) {
        const requestedDate = String(process.env.ADS_DATE || '').trim();
        const dates = (metricRows || []).filter(row => String(row.owner_id) === String(account.owner_id))
            .map(row => String(row.metric_date)).filter(date => !requestedDate || date === requestedDate);
        console.log(`[ADS-BACKFILL] ${account.client_name} (${account.ml_user_id}): ${dates.length} dias.`);
        try {
            const { accessToken } = await MLTokenService.getValidAccessToken(account.owner_id, account.owner_id);
            for (const metricDate of dates) {
                try {
                    const performance = await MLMetricsService.getAdsDailyPerformance(accessToken, metricDate);
                    const now = new Date().toISOString();
                    const { data: updated, error } = await supabase.from('ml_client_commerce_daily').update({
                        ads_revenue: performance.ads_revenue,
                        ads_investment: performance.ads_investment,
                        roas: performance.roas,
                        tacos: performance.tacos,
                        ads_organic_revenue: performance.organic_revenue,
                        ads_source_version: 'product_ads_ad_groups_v1',
                        ads_audit_data: performance.audit,
                        ads_collected_at: now,
                        updated_at: now,
                    }).eq('owner_id', account.owner_id).eq('metric_date', metricDate).select('id');
                    if (error) throw error;
                    if (!updated?.length) throw new Error('Linha comercial correspondente nao encontrada.');
                    completed += 1;
                } catch (error: any) {
                    failures += 1;
                    console.error(`[ADS-BACKFILL] ${account.client_name} ${metricDate}:`, error?.response?.data || error?.message || error);
                }
            }
        } catch (error: any) {
            failures += dates.length;
            console.error(`[ADS-BACKFILL] ${account.client_name}: token indisponivel:`, error?.message || error);
        }
    }
    console.log(`[ADS-BACKFILL] Concluido: ${completed} dias persistidos; ${failures} falhas.`);
    if (failures > 0) process.exitCode = 1;
}

main().catch(error => {
    console.error('[ADS-BACKFILL] Falha fatal:', error?.response?.data || error?.message || error);
    process.exit(1);
});
