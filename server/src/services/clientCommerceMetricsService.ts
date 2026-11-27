import { supabase } from '../config/supabase';
import { isCommercePlan } from '../utils/commercePlans';
import { previousLocalDate } from '../utils/commerceDaily';

type DailyRow = {
    metric_date: string; total_revenue: number | string; visits: number | string; orders: number | string;
    ads_revenue: number | string | null; ads_investment: number | string | null;
    roas: number | string | null; tacos: number | string | null; ads_organic_revenue: number | string | null;
    ads_collected_at: string | null;
    ads_audit_data: { has_product_ads?: boolean } | null;
};
type CommerceAccount = { owner_id: string; ml_user_id: string; client_name: string | null; plano: string | null };

export const sumCommerceDaily = (rows: DailyRow[]) => sum(rows);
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
const isManagementPlan = (plan: string | null) => isCommercePlan(plan);

export type MetricsPeriod = { from: string; to: string };
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
export const MAX_METRICS_PERIOD_DAYS = 366;

/** Período escolhido na tela; null = padrão (7 dias mais recentes de cada cliente × 7 anteriores). */
export function parseMetricsPeriod(from: unknown, to: unknown): MetricsPeriod | null {
    if (!from && !to) return null;
    const a = String(from || ''), b = String(to || '');
    const bad = (message: string) => Object.assign(new Error(message), { status: 400 });
    if (!ISO_DATE.test(a) || !ISO_DATE.test(b) || Number.isNaN(Date.parse(`${a}T00:00:00Z`)) || Number.isNaN(Date.parse(`${b}T00:00:00Z`))) throw bad('Período inválido.');
    if (a > b) throw bad('A data inicial precisa ser antes da final.');
    // Só dias fechados: o fim é no máximo ontem (São Paulo).
    const yesterday = previousLocalDate();
    if (a > yesterday) throw bad('Escolha um período até ontem.');
    if (b > yesterday) return parseMetricsPeriod(a, yesterday);
    if (daysBetween(a, b) > MAX_METRICS_PERIOD_DAYS) throw bad(`Escolha no máximo ${MAX_METRICS_PERIOD_DAYS} dias.`);
    return { from: a, to: b };
}

/** Período anterior de mesmo tamanho, colado antes do escolhido. */
export const previousPeriodOf = (period: MetricsPeriod): MetricsPeriod => {
    const length = daysBetween(period.from, period.to);
    return { from: shiftDate(period.from, -length), to: shiftDate(period.from, -1) };
};

export const buildDashboard = (account: CommerceAccount, sourceRows: DailyRow[], period: MetricsPeriod | null = null) => {
    const sorted = [...sourceRows].sort((a, b) => a.metric_date.localeCompare(b.metric_date));
    const rows = period ? sorted : sorted.slice(-30);
    if (!rows.length) return null;
    const lastDate = period ? period.to : rows.at(-1)!.metric_date;
    const currentFrom = period ? period.from : shiftDate(lastDate, -6);
    const previous_ = period ? previousPeriodOf(period) : { from: shiftDate(lastDate, -13), to: shiftDate(lastDate, -7) };
    const previousFrom = previous_.from;
    const previousTo = previous_.to;
    const currentRows = rows.filter(row => row.metric_date >= currentFrom && row.metric_date <= lastDate);
    const previousRows = rows.filter(row => row.metric_date >= previousFrom && row.metric_date <= previousTo);
    const expectedDates = Array.from({ length: daysBetween(previousFrom, lastDate) }, (_, index) => shiftDate(previousFrom, index));
    const availableDates = new Set(rows.map(row => row.metric_date));
    const missingDates = expectedDates.filter(date => !availableDates.has(date));
    const advertisingDates = new Set(rows.filter(row => row.ads_collected_at).map(row => row.metric_date));
    const missingAdvertisingDates = expectedDates.filter(date => !advertisingDates.has(date));
    const current = sum(currentRows);
    const previous = sum(previousRows);
    return {
        client: { ownerId: account.owner_id, mlUserId: account.ml_user_id, name: String(account.client_name || '').trim() || 'Cliente sem nome' },
        coverage: { from: rows[0].metric_date, to: rows.at(-1)!.metric_date, days: rows.length },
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
        total30Days: sum(rows.slice(-30)),
        daily: (period ? rows.filter(row => row.metric_date >= currentFrom) : rows).map(row => ({
            date: row.metric_date, revenue: Number(row.total_revenue || 0), visits: Number(row.visits || 0), orders: Number(row.orders || 0),
            conversionRate: Number(row.visits || 0) > 0 ? (Number(row.orders || 0) / Number(row.visits)) * 100 : 0,
            adsRevenue: Number(row.ads_revenue || 0), adsInvestment: Number(row.ads_investment || 0),
            roas: Number(row.roas || 0), tacos: Number(row.tacos || 0),
        })),
    };
};

const DAILY_SELECT = 'owner_id,metric_date,total_revenue,visits,orders,ads_revenue,ads_investment,roas,tacos,ads_organic_revenue,ads_collected_at,ads_audit_data';

/** Linhas de um intervalo, em páginas de 1000 (o Supabase corta cada resposta em 1000 linhas). */
async function rowsInRange(from: string, to: string, ownerId?: string) {
    const out: any[] = [];
    for (let page = 0; page < 200; page++) {
        let query = supabase.from('ml_client_commerce_daily').select(DAILY_SELECT).gte('metric_date', from).lte('metric_date', to);
        if (ownerId) query = query.eq('owner_id', ownerId);
        const { data, error } = await query.order('metric_date', { ascending: true }).order('owner_id', { ascending: true }).range(page * 1000, page * 1000 + 999);
        if (error) throw error;
        out.push(...(data || []));
        if (!data || data.length < 1000) break;
    }
    return out;
}

/** Primeiro dia com dados coletados (de qualquer cliente, ou de um só). */
async function firstDataDate(ownerId?: string) {
    let query = supabase.from('ml_client_commerce_daily').select('metric_date');
    if (ownerId) query = query.eq('owner_id', ownerId);
    const { data, error } = await query.order('metric_date', { ascending: true }).limit(1).maybeSingle();
    if (error) throw error;
    return (data?.metric_date as string | undefined) || null;
}

const blockBeforeData = (period: MetricsPeriod | null, first: string | null) => {
    if (period && (!first || period.from < first)) {
        throw Object.assign(new Error(first ? `Não temos dados antes de ${first.split('-').reverse().join('/')}. Escolha um período a partir dessa data.` : 'Ainda não temos dados coletados.'), { status: 400 });
    }
};

export class ClientCommerceMetricsService {
    static async dashboard(mlUserId: string, period: MetricsPeriod | null = null) {
        const { data: account, error: accountError } = await supabase.from('ml_tokens').select('owner_id,ml_user_id,client_name,plano')
            .eq('ml_user_id', mlUserId).order('updated_at', { ascending: false }).limit(1).maybeSingle();
        if (accountError) throw accountError;
        if (!account) throw Object.assign(new Error('Cliente não encontrado.'), { status: 404 });
        if (!isManagementPlan(account.plano)) throw Object.assign(new Error('Cliente fora dos planos com coleta (Gestão ou Publicidade).'), { status: 404 });
        const { data: role, error: roleError } = await supabase.from('user_roles').select('is_active')
            .eq('linked_owner_id', account.owner_id).eq('role', 'cliente').maybeSingle();
        if (roleError) throw roleError;
        if (!role?.is_active) throw Object.assign(new Error('Cliente inativo.'), { status: 404 });
        let data: any[] = [];
        blockBeforeData(period, await firstDataDate(account.owner_id));
        if (period) {
            data = await rowsInRange(previousPeriodOf(period).from, period.to, account.owner_id);
        } else {
            const { data: latest, error } = await supabase.from('ml_client_commerce_daily').select(DAILY_SELECT)
                .eq('owner_id', account.owner_id).order('metric_date', { ascending: false }).limit(30);
            if (error) throw error;
            data = latest || [];
        }
        const dashboard = buildDashboard(account as CommerceAccount, data as DailyRow[], period);
        if (!dashboard) throw Object.assign(new Error('Ainda não existem métricas coletadas para este cliente.'), { status: 404 });
        return dashboard;
    }

    static async dashboards(period: MetricsPeriod | null = null) {
        const first = await firstDataDate();
        blockBeforeData(period, first);
        let metricRows: any[];
        if (period) {
            metricRows = await rowsInRange(previousPeriodOf(period).from, period.to);
        } else {
            const { data, error: metricsError } = await supabase.from('ml_client_commerce_daily')
                .select(DAILY_SELECT).order('metric_date', { ascending: false }).limit(5000);
            if (metricsError) throw metricsError;
            metricRows = data || [];
        }
        const ownerIds = [...new Set((metricRows || []).map(row => String(row.owner_id)))];
        if (!ownerIds.length) return { period, firstDataDate: first, clients: [] };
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
        const clients = [...uniqueAccounts.values()].map(account => buildDashboard(account, rowsByOwner.get(account.owner_id) || [], period))
            .filter((dashboard): dashboard is NonNullable<typeof dashboard> => Boolean(dashboard))
            .sort((a, b) => String(a.client.name || '').localeCompare(String(b.client.name || ''), 'pt-BR'));
        return {
            period, firstDataDate: first,
            clients: clients.map(({ client, coverage, comparison }) => ({ client, coverage, comparison })),
        };
    }
}
