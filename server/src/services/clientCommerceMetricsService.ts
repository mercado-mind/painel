import { supabase } from '../config/supabase';

type DailyRow = {
    metric_date: string; total_revenue: number | string; visits: number | string; orders: number | string;
    ads_revenue: number | string | null; ads_investment: number | string | null;
    roas: number | string | null; tacos: number | string | null; ads_organic_revenue: number | string | null;
    ads_collected_at: string | null;
    ads_audit_data: { has_product_ads?: boolean } | null;
};
type CommerceAccount = { owner_id: string; ml_user_id: string; client_name: string | null; plano: string | null };

const sum = (rows: DailyRow[]) => {
    const revenue = rows.reduce((total, row) => total + Number(row.total_revenue || 0), 0);
    const visits = rows.reduce((total, row) => total + Number(row.visits || 0), 0);
    const orders = rows.reduce((total, row) => total + Number(row.orders || 0), 0);
    const adsRevenue = rows.reduce((total, row) => total + Number(row.ads_revenue || 0), 0);
    const adsInvestment = rows.reduce((total, row) => total + Number(row.ads_investment || 0), 0);
    const organicRevenue = rows.reduce((total, row) => total + Number(row.ads_organic_revenue || 0), 0);
    return {
        revenue: Math.round((revenue + Number.EPSILON) * 100) / 100, visits, orders,
        conversionRate: visits > 0 ? (orders / visits) * 100 : 0,
        adsRevenue: Math.round((adsRevenue + Number.EPSILON) * 100) / 100,
        adsInvestment: Math.round((adsInvestment + Number.EPSILON) * 100) / 100,
        roas: adsInvestment > 0 ? adsRevenue / adsInvestment : 0,
        tacos: adsRevenue + organicRevenue > 0 ? (adsInvestment / (adsRevenue + organicRevenue)) * 100 : 0,
        adsAvailable: rows.some(row => row.ads_audit_data?.has_product_ads === true),
    };
};
const shiftDate = (value: string, days: number) => {
    const date = new Date(`${value}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
};
const variation = (current: number, previous: number) => previous > 0 ? ((current - previous) / previous) * 100 : current > 0 ? 100 : 0;
const isManagementPlan = (plan: string | null) => String(plan || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase() === 'gestao';

export const buildDashboard = (account: CommerceAccount, sourceRows: DailyRow[]) => {
    const rows = [...sourceRows].sort((a, b) => a.metric_date.localeCompare(b.metric_date)).slice(-30);
    if (!rows.length) return null;
    const lastDate = rows.at(-1)!.metric_date;
    const currentFrom = shiftDate(lastDate, -6);
    const previousFrom = shiftDate(lastDate, -13);
    const previousTo = shiftDate(lastDate, -7);
    const currentRows = rows.filter(row => row.metric_date >= currentFrom && row.metric_date <= lastDate);
    const previousRows = rows.filter(row => row.metric_date >= previousFrom && row.metric_date <= previousTo);
    const expectedDates = Array.from({ length: 14 }, (_, index) => shiftDate(previousFrom, index));
    const availableDates = new Set(rows.map(row => row.metric_date));
    const missingDates = expectedDates.filter(date => !availableDates.has(date));
    const advertisingDates = new Set(rows.filter(row => row.ads_collected_at).map(row => row.metric_date));
    const missingAdvertisingDates = expectedDates.filter(date => !advertisingDates.has(date));
    const current = sum(currentRows);
    const previous = sum(previousRows);
    return {
        client: { ownerId: account.owner_id, mlUserId: account.ml_user_id, name: String(account.client_name || '').trim() || 'Cliente sem nome' },
        coverage: { from: rows[0].metric_date, to: lastDate, days: rows.length },
        comparison: {
            available: missingDates.length === 0,
            missingDates,
            advertisingAvailable: missingAdvertisingDates.length === 0,
            missingAdvertisingDates,
            currentPeriod: { from: currentFrom, to: lastDate }, previousPeriod: { from: previousFrom, to: previousTo }, current, previous,
            variation: {
                revenue: variation(current.revenue, previous.revenue), visits: variation(current.visits, previous.visits),
                conversionRate: variation(current.conversionRate, previous.conversionRate),
                adsRevenue: variation(current.adsRevenue, previous.adsRevenue), adsInvestment: variation(current.adsInvestment, previous.adsInvestment),
                roas: variation(current.roas, previous.roas), tacos: variation(current.tacos, previous.tacos),
            },
        },
        total30Days: sum(rows),
        daily: rows.map(row => ({
            date: row.metric_date, revenue: Number(row.total_revenue || 0), visits: Number(row.visits || 0), orders: Number(row.orders || 0),
            conversionRate: Number(row.visits || 0) > 0 ? (Number(row.orders || 0) / Number(row.visits)) * 100 : 0,
            adsRevenue: Number(row.ads_revenue || 0), adsInvestment: Number(row.ads_investment || 0),
            roas: Number(row.roas || 0), tacos: Number(row.tacos || 0),
        })),
    };
};

export class ClientCommerceMetricsService {
    static async dashboard(mlUserId: string) {
        const { data: account, error: accountError } = await supabase.from('ml_tokens').select('owner_id,ml_user_id,client_name,plano')
            .eq('ml_user_id', mlUserId).order('updated_at', { ascending: false }).limit(1).maybeSingle();
        if (accountError) throw accountError;
        if (!account) throw Object.assign(new Error('Cliente não encontrado.'), { status: 404 });
        if (!isManagementPlan(account.plano)) throw Object.assign(new Error('Cliente fora do plano Gestão.'), { status: 404 });
        const { data: role, error: roleError } = await supabase.from('user_roles').select('is_active')
            .eq('linked_owner_id', account.owner_id).eq('role', 'cliente').maybeSingle();
        if (roleError) throw roleError;
        if (!role?.is_active) throw Object.assign(new Error('Cliente inativo.'), { status: 404 });
        const { data, error } = await supabase.from('ml_client_commerce_daily').select('metric_date,total_revenue,visits,orders,ads_revenue,ads_investment,roas,tacos,ads_organic_revenue,ads_collected_at,ads_audit_data')
            .eq('owner_id', account.owner_id).order('metric_date', { ascending: false }).limit(30);
        if (error) throw error;
        const dashboard = buildDashboard(account as CommerceAccount, (data || []) as DailyRow[]);
        if (!dashboard) throw Object.assign(new Error('Ainda não existem métricas coletadas para este cliente.'), { status: 404 });
        return dashboard;
    }

    static async dashboards() {
        const { data: metricRows, error: metricsError } = await supabase.from('ml_client_commerce_daily')
            .select('owner_id,metric_date,total_revenue,visits,orders,ads_revenue,ads_investment,roas,tacos,ads_organic_revenue,ads_collected_at,ads_audit_data').order('metric_date', { ascending: false }).limit(5000);
        if (metricsError) throw metricsError;
        const ownerIds = [...new Set((metricRows || []).map(row => String(row.owner_id)))];
        if (!ownerIds.length) return { clients: [] };
        const [{ data: accounts, error: accountsError }, { data: roles, error: rolesError }] = await Promise.all([
            supabase.from('ml_tokens').select('owner_id,ml_user_id,client_name,plano,updated_at').in('owner_id', ownerIds).order('updated_at', { ascending: false }),
            supabase.from('user_roles').select('linked_owner_id,is_active').in('linked_owner_id', ownerIds).eq('role', 'cliente'),
        ]);
        if (accountsError) throw accountsError;
        if (rolesError) throw rolesError;
        const activeOwners = new Set((roles || []).filter(role => role.is_active).map(role => String(role.linked_owner_id)));
        const uniqueAccounts = new Map<string, CommerceAccount>();
        for (const account of accounts || []) {
            const ownerId = String(account.owner_id);
            if (!uniqueAccounts.has(ownerId) && activeOwners.has(ownerId) && isManagementPlan(account.plano)) uniqueAccounts.set(ownerId, account as CommerceAccount);
        }
        const rowsByOwner = new Map<string, DailyRow[]>();
        for (const row of metricRows || []) {
            const ownerId = String(row.owner_id);
            const rows = rowsByOwner.get(ownerId) || [];
            rows.push(row as DailyRow);
            rowsByOwner.set(ownerId, rows);
        }
        const clients = [...uniqueAccounts.values()].map(account => buildDashboard(account, rowsByOwner.get(account.owner_id) || []))
            .filter((dashboard): dashboard is NonNullable<typeof dashboard> => Boolean(dashboard))
            .sort((a, b) => String(a.client.name || '').localeCompare(String(b.client.name || ''), 'pt-BR'));
        return {
            clients: clients.map(({ client, coverage, comparison }) => ({ client, coverage, comparison })),
        };
    }
}
