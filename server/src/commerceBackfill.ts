import { supabase } from './config/supabase';
import { MLTokenService } from './services/mlTokenService';
import { MLMetricsService } from './services/mlMetricsService';

const DEV_PROJECT_REF = 'xixiqxoxrhgmwarczrfb';
const PRODUCTION_PROJECT_REF = 'dhgvskszxuhtbjldbkel';
const TIME_ZONE = 'America/Sao_Paulo';

function projectRef(): string {
    try { return new URL(process.env.SUPABASE_URL || '').hostname.split('.')[0] || ''; }
    catch { return ''; }
}

function previousLocalDate(): string {
    const current = new Intl.DateTimeFormat('en-CA', {
        timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(new Date());
    const date = new Date(`${current}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() - 1);
    return date.toISOString().slice(0, 10);
}

function dateRange(endDate: string, days: number): string[] {
    const end = new Date(`${endDate}T00:00:00Z`);
    return Array.from({ length: days }, (_, index) => {
        const date = new Date(end);
        date.setUTCDate(date.getUTCDate() - (days - index - 1));
        return date.toISOString().slice(0, 10);
    });
}

async function main() {
    const targetProject = projectRef();
    const productionAllowed = process.env.COMMERCE_ALLOW_PRODUCTION === 'true';
    if (targetProject !== DEV_PROJECT_REF && !(targetProject === PRODUCTION_PROJECT_REF && productionAllowed)) {
        throw new Error(`Execucao bloqueada para o projeto ${targetProject || 'desconhecido'}. Use DEV ou confirme explicitamente a producao.`);
    }
    const requestedClient = process.env.COMMERCE_CLIENT || 'João';
    const days = Math.min(30, Math.max(1, Number(process.env.COMMERCE_DAYS) || 30));
    const endDate = process.env.COMMERCE_END_DATE || previousLocalDate();

    const { data: accounts, error } = await supabase.from('ml_tokens')
        .select('owner_id,ml_user_id,client_name,plano,is_robot_active,updated_at')
        .or(`client_name.ilike.%${requestedClient}%,ml_user_id.eq.${requestedClient}`)
        .order('updated_at', { ascending: false })
        .limit(5);
    if (error) throw error;
    if (!accounts?.length) throw new Error(`Cliente ${requestedClient} nao encontrado no DEV.`);
    const account = accounts[0];
    if (String(account.plano || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase() !== 'gestao') {
        throw new Error('Cliente bloqueado: plano diferente de Gestao.');
    }
    if (!account.is_robot_active) throw new Error('Cliente bloqueado: robo inativo.');
    const { data: role, error: roleError } = await supabase.from('user_roles')
        .select('is_active,role').eq('linked_owner_id', account.owner_id).eq('role', 'cliente').maybeSingle();
    if (roleError) throw roleError;
    if (!role?.is_active) throw new Error('Cliente bloqueado: cadastro inativo.');

    const { accessToken, mlUserId } = await MLTokenService.getValidAccessToken(account.owner_id, account.owner_id);
    const dates = dateRange(endDate, days);
    console.log(`[COMMERCE-BACKFILL] ${account.client_name} (${mlUserId}): ${dates[0]} ate ${dates.at(-1)}.`);
    if (process.env.COMMERCE_VALIDATE_ONLY === 'true') {
        const aggregate = await MLMetricsService.getCommerceDailyPerformance(accessToken, mlUserId, dates[0], dates.at(-1)!);
        const { data: persisted, error: persistedError } = await supabase.from('ml_client_commerce_daily')
            .select('total_revenue,visits,orders').eq('owner_id', account.owner_id)
            .gte('metric_date', dates[0]).lte('metric_date', dates.at(-1)!);
        if (persistedError) throw persistedError;
        const stored = (persisted || []).reduce((total, row) => ({
            revenue: total.revenue + Number(row.total_revenue || 0),
            visits: total.visits + Number(row.visits || 0),
            orders: total.orders + Number(row.orders || 0),
        }), { revenue: 0, visits: 0, orders: 0 });
        const normalizedStoredRevenue = Math.round((stored.revenue + Number.EPSILON) * 100) / 100;
        const matches = {
            revenue: normalizedStoredRevenue === aggregate.revenue,
            visits: stored.visits === aggregate.visits,
            orders: stored.orders === aggregate.orders,
        };
        console.log('[COMMERCE-VALIDATION]', JSON.stringify({
            period: { from: dates[0], to: dates.at(-1) },
            stored: { ...stored, revenue: normalizedStoredRevenue },
            mercado_livre: {
                revenue: aggregate.revenue, visits: aggregate.visits, orders: aggregate.orders,
                audit: aggregate.audit,
            },
            matches,
        }));
        if (!matches.revenue || !matches.visits || !matches.orders) {
            throw new Error('Validacao divergente: os totais persistidos nao conferem com o agregado do Mercado Livre.');
        }
        return;
    }
    let completed = 0;
    for (const metricDate of dates) {
        const performance = await MLMetricsService.getCommerceDailyPerformance(accessToken, mlUserId, metricDate);
        const now = new Date().toISOString();
        const { error: saveError } = await supabase.from('ml_client_commerce_daily').upsert({
            owner_id: account.owner_id,
            ml_user_id: mlUserId,
            metric_date: metricDate,
            total_revenue: performance.revenue,
            visits: performance.visits,
            orders: performance.orders,
            conversion_rate: performance.conversion_rate,
            source_version: 'commerce_v1',
            audit_data: performance.audit,
            collected_at: now,
            updated_at: now,
        }, { onConflict: 'owner_id,metric_date' });
        if (saveError) throw saveError;
        completed += 1;
        if (process.env.COMMERCE_QUIET !== 'true') {
            console.log(`[COMMERCE-BACKFILL] ${metricDate}: faturamento=${performance.revenue} visitas=${performance.visits} pedidos=${performance.orders} conversao=${performance.conversion_rate.toFixed(4)}%`);
        }
    }
    console.log(`[COMMERCE-BACKFILL] Concluido: ${completed}/${dates.length} dias persistidos.`);
}

main().then(() => process.exit(0)).catch((error) => {
    console.error('[COMMERCE-BACKFILL] Falha:', error?.response?.data || error?.message || error);
    process.exit(1);
});
