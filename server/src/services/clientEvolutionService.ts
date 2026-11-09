/**
 * Evolução do cliente com a Mercado Mind: os 30 dias antes do início do contrato ("antes", guardado uma vez)
 * comparados com os 30 dias mais recentes ("agora"). Fonte: ml_client_commerce_daily (coleta diária do painel).
 * A coleta do "antes" roda na fila client-evolution-baseline (worker), uma tarefa por vez.
 */
import { supabase } from '../config/supabase';
import { runCommerceDaily } from '../commerceDaily';
import { previousLocalDate } from '../utils/commerceDaily';
import { enqueueClientEvolutionSoon } from '../queues/clientEvolutionQueue';
import {
    addDays, baselineStatus, baselineWindow, ContractLite, contractEntry, DailyMetrics, datesBetween, missingBaselineDates, monthBuckets, parsePeriod, PeriodTotals, totals, variation,
} from './clientEvolutionRules';

const PRODUCTION_PROJECT_REF = 'dhgvskszxuhtbjldbkel';
const DAILY_FIELDS = 'metric_date,total_revenue,visits,orders,ads_revenue,ads_investment,ads_collected_at';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const today = () => addDays(previousLocalDate(), 1);
const isProduction = () => String(process.env.SUPABASE_URL || '').includes(PRODUCTION_PROJECT_REF);

export class EvolutionError extends Error { constructor(message: string, public status = 400) { super(message); } }

async function account(ownerId: string) {
    const { data, error } = await supabase.from('ml_tokens').select('owner_id, ml_user_id, client_name, plano, created_at')
        .eq('owner_id', ownerId).order('updated_at', { ascending: false }).limit(1).maybeSingle();
    if (error) throw error;
    return data as { owner_id: string; ml_user_id: string | null; client_name: string | null; plano: string | null; created_at: string } | null;
}

/** Todas as linhas de uma consulta, em páginas de 1000 (o Supabase corta cada resposta em 1000). */
async function fetchAll<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: any }>): Promise<T[]> {
    const out: T[] = [];
    for (let i = 0; i < 200; i++) {
        const { data, error } = await page(i * 1000, i * 1000 + 999);
        if (error) throw error;
        out.push(...(data || []));
        if (!data || data.length < 1000) break;
    }
    return out;
}

async function dailyRows(ownerId: string, from: string, to: string) {
    return fetchAll<DailyMetrics>((a, b) => supabase.from('ml_client_commerce_daily').select(DAILY_FIELDS)
        .eq('owner_id', ownerId).gte('metric_date', from).lte('metric_date', to).order('metric_date').range(a, b) as any);
}

const CONTRACT_FIELDS = 'id, ml_token_id, status, start_date, previous_contract_id';

/** Início do contrato do cliente (primeiro da cadeia de renovações do contrato atual). */
async function contractStart(ownerId: string) {
    const { data: tokens, error } = await supabase.from('ml_tokens').select('id').eq('owner_id', ownerId);
    if (error) throw error;
    const ids = (tokens || []).map((t: any) => t.id).filter(Boolean);
    if (!ids.length) return null;
    const { data: contracts, error: contractError } = await supabase.from('contracts').select(CONTRACT_FIELDS).in('ml_token_id', ids);
    if (contractError) throw contractError;
    const list = [...((contracts || []) as ContractLite[])];
    // Renovações: o contrato anterior pode estar sem ml_token_id; busca pela cadeia (previous_contract_id).
    for (let i = 0; i < 20; i++) {
        const have = new Set(list.map((c) => Number(c.id)));
        const missing = [...new Set(list.map((c) => c.previous_contract_id).filter((id): id is number => id != null && !have.has(Number(id))))];
        if (!missing.length) break;
        const { data: prev, error: prevError } = await supabase.from('contracts').select(CONTRACT_FIELDS).in('id', missing);
        if (prevError) throw prevError;
        if (!prev?.length) break;
        list.push(...(prev as ContractLite[]));
    }
    return contractEntry(list);
}

/** Inclui na lista os contratos anteriores (cadeia de renovações) que estão em `byId`. */
function withPredecessors(list: ContractLite[], byId: Map<number, ContractLite>) {
    const out = [...list];
    const have = new Set(out.map((c) => Number(c.id)));
    for (let i = 0; i < out.length && i < 200; i++) {
        const prevId = out[i].previous_contract_id;
        if (prevId == null || have.has(Number(prevId))) continue;
        const prev = byId.get(Number(prevId));
        if (prev) { out.push(prev); have.add(Number(prev.id)); }
    }
    return out;
}

/** Primeiro dia com dados coletados do cliente (antes dele, a tela bloqueia as datas). */
async function firstDataDate(ownerId: string) {
    const { data, error } = await supabase.from('ml_client_commerce_daily').select('metric_date')
        .eq('owner_id', ownerId).order('metric_date', { ascending: true }).limit(1).maybeSingle();
    if (error) throw error;
    return (data?.metric_date as string | undefined) || null;
}

const coverage = (rows: DailyMetrics[]) => ({
    commerce: new Set(rows.map((r) => r.metric_date)),
    advertising: new Set(rows.filter((r) => r.ads_collected_at).map((r) => r.metric_date)),
});

export class ClientEvolutionService {
    /**
     * Registro do "antes". Entrada = início do contrato (o primeiro da cadeia de renovações).
     * Sem contrato, não há evolução (null). Se a data do contrato mudar, o "antes" é refeito para a nova janela.
     */
    static async ensureBaseline(ownerId: string) {
        const entry = await contractStart(ownerId);
        if (!entry) return null;
        const win = baselineWindow(entry.date);
        const { data: existing, error } = await supabase.from('client_evolution_baselines').select('*').eq('owner_id', ownerId).maybeSingle();
        if (error) throw error;
        if (existing && String(existing.entry_date).slice(0, 10) === entry.date) return existing as any;
        const acc = await account(ownerId);
        if (!acc?.ml_user_id) throw new EvolutionError('Cliente sem Mercado Livre conectado.', 404);
        const at = new Date().toISOString();
        if (existing) {
            const { data: reset, error: resetError } = await supabase.from('client_evolution_baselines').update({
                ml_user_id: acc.ml_user_id, contract_id: entry.contractId, entry_date: entry.date, window_from: win.from, window_to: win.to,
                status: 'pending', days_with_data: 0, ads_days: 0, revenue: null, visits: null, orders: null, ads_investment: null, ads_revenue: null,
                roas: null, tacos: null, attempts: 0, last_error: null, frozen_at: null, updated_at: at,
            }).eq('owner_id', ownerId).eq('entry_date', existing.entry_date).select('*').maybeSingle();
            if (resetError) throw resetError;
            console.log(`[EVOLUCAO] ${ownerId}: início do contrato mudou de ${existing.entry_date} para ${entry.date}; "antes" refeito.`);
            return (reset || existing) as any;
        }
        const { data: created, error: insertError } = await supabase.from('client_evolution_baselines').upsert({
            owner_id: ownerId, ml_user_id: acc.ml_user_id, contract_id: entry.contractId, entry_date: entry.date, window_from: win.from, window_to: win.to,
        }, { onConflict: 'owner_id', ignoreDuplicates: true }).select('*').maybeSingle();
        if (insertError) throw insertError;
        if (created) return created as any;
        const { data: again } = await supabase.from('client_evolution_baselines').select('*').eq('owner_id', ownerId).maybeSingle();
        return again as any;
    }

    /** Job da fila: busca os dias do "antes" que faltam (um por vez) e guarda os totais quando não há mais o que buscar. */
    static async runBaseline(ownerId: string) {
        const row = await this.ensureBaseline(ownerId);
        if (!row) return { status: 'sem_contrato', skipped: true };
        if (row.status !== 'pending') return { status: row.status, skipped: true };
        const acc = await account(ownerId);
        const now = today();
        let rows = await dailyRows(ownerId, row.window_from, row.window_to);
        let missing = missingBaselineDates(row.entry_date, now, coverage(rows));
        const errors: string[] = [];
        // O coletor diário só grava em produção (homologação usa os dados que já existem no banco).
        if (missing.length && isProduction() && acc?.ml_user_id) {
            for (const item of missing) {
                try {
                    await runCommerceDaily({
                        metricDate: item.date, ownerId, client: String(acc.ml_user_id), scopes: item.scopes,
                        commerceReconciliationDays: 1, adsReconciliationDays: 1, throwOnFailure: true,
                    });
                } catch (error: any) {
                    errors.push(`${item.date}: ${String(error?.message || error).slice(0, 160)}`);
                    // Conta fora da coleta diária (plano/ativo): não adianta tentar os outros dias agora.
                    if (/não encontrado ou não elegível/i.test(String(error?.message))) break;
                }
            }
            rows = await dailyRows(ownerId, row.window_from, row.window_to);
            missing = missingBaselineDates(row.entry_date, now, coverage(rows));
        }
        const t = totals(rows, row.window_from, row.window_to);
        const attempts = Number(row.attempts || 0) + 1;
        const status = baselineStatus(t, isProduction() ? missing.length : 0, attempts);
        const at = new Date().toISOString();
        const { error } = await supabase.from('client_evolution_baselines').update({
            status, days_with_data: t.daysWithData, ads_days: t.adsDays, revenue: t.revenue, visits: t.visits, orders: t.orders,
            ads_investment: t.adsInvestment, ads_revenue: t.adsRevenue, roas: t.roas, tacos: t.tacos,
            attempts, last_attempt_at: at, last_error: errors.length ? errors.slice(0, 5).join(' | ') : null,
            frozen_at: status === 'pending' ? null : at, updated_at: at,
        }).eq('owner_id', ownerId).eq('status', 'pending').eq('entry_date', row.entry_date);
        if (error) throw error;
        return { status, missing: missing.length, errors: errors.length };
    }

    /** Clientes com Mercado Livre conectado e acesso ativo, para o seletor da tela. */
    static async clients() {
        const [tokens, roles, contracts] = await Promise.all([
            fetchAll<any>((a, b) => supabase.from('ml_tokens').select('id, owner_id, ml_user_id, client_name, plano, created_at, updated_at')
                .not('ml_user_id', 'is', null).order('updated_at', { ascending: false }).order('id').range(a, b) as any),
            fetchAll<any>((a, b) => supabase.from('user_roles').select('linked_owner_id, is_active').eq('role', 'cliente').eq('is_active', true).order('linked_owner_id').range(a, b) as any),
            fetchAll<any>((a, b) => supabase.from('contracts').select(CONTRACT_FIELDS).order('id').range(a, b) as any),
        ]);
        const contractById = new Map<number, ContractLite>(contracts.map((c: any) => [Number(c.id), c]));
        const ownerByToken = new Map((tokens || []).map((t: any) => [String(t.id), String(t.owner_id)]));
        const contractsByOwner = new Map<string, ContractLite[]>();
        for (const c of (contracts || []) as any[]) {
            if (!c.ml_token_id) continue;
            const owner = ownerByToken.get(String(c.ml_token_id));
            if (!owner) continue;
            contractsByOwner.set(owner, [...(contractsByOwner.get(owner) || []), c]);
        }
        const active = new Set((roles || []).map((r: any) => String(r.linked_owner_id)));
        const seen = new Set<string>();
        const out: Array<{ ownerId: string; name: string; plan: string | null; entryDate: string | null }> = [];
        for (const t of (tokens || []) as any[]) {
            const id = String(t.owner_id);
            if (seen.has(id) || !active.has(id)) continue;
            seen.add(id);
            const entry = contractEntry(withPredecessors(contractsByOwner.get(id) || [], contractById));
            out.push({ ownerId: id, name: t.client_name || 'Cliente sem nome', plan: t.plano || null, entryDate: entry?.date || null });
        }
        return out.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    }

    /**
     * Tela "Evolução do cliente". Sem períodos: base = 30 dias antes do contrato (o guardado) e comparação = últimos
     * 30 dias. Com períodos (de/até), compara quaisquer dois intervalos; a base só usa o guardado se for a mesma janela.
     */
    static async view(ownerId: string, periods: { baseFrom?: unknown; baseTo?: unknown; compareFrom?: unknown; compareTo?: unknown } = {}) {
        if (!UUID_RE.test(ownerId)) throw new EvolutionError('Cliente inválido.', 404);
        const acc = await account(ownerId);
        if (!acc?.ml_user_id) throw new EvolutionError('Cliente sem Mercado Livre conectado.', 404);
        const row = await this.ensureBaseline(ownerId);
        if (!row) throw new EvolutionError('Este cliente não tem contrato cadastrado. A evolução começa na data de início do contrato: cadastre o contrato para ver a comparação.', 404);
        // "Antes" novo (cliente sem registro ou contrato com data alterada): coloca na fila sem esperar a varredura diária.
        // Não espera o Redis: a tela abre mesmo com a fila fora do ar (a varredura diária repõe).
        if (row.status === 'pending' && !Number(row.attempts)) void enqueueClientEvolutionSoon(ownerId, 'manual');
        const lastDay = previousLocalDate();
        let baseRange: { from: string; to: string } | null;
        let compareRange: { from: string; to: string } | null;
        try {
            baseRange = parsePeriod(periods.baseFrom, periods.baseTo, lastDay);
            compareRange = parsePeriod(periods.compareFrom, periods.compareTo, lastDay);
        } catch (error: any) {
            throw new EvolutionError(error.message, error.status || 400);
        }
        const window = { from: String(row.window_from).slice(0, 10), to: String(row.window_to).slice(0, 10) };
        const entry = String(row.entry_date).slice(0, 10);
        const firstData = await firstDataDate(ownerId);
        // Períodos escolhidos: só dentro dos dias que temos, e os dois com o mesmo número de dias.
        const baseIsWindow = !!baseRange && baseRange.from === window.from && baseRange.to === window.to;
        for (const [name, r] of [['base', baseIsWindow ? null : baseRange], ['comparado', compareRange]] as const) {
            if (r && (!firstData || r.from < firstData)) {
                throw new EvolutionError(firstData ? `Não temos dados deste cliente antes de ${firstData.split('-').reverse().join('/')}. Escolha o período ${name} a partir dessa data.` : 'Ainda não temos dados coletados deste cliente.', 400);
            }
        }
        const isBaseline = !baseRange || (baseRange.from === window.from && baseRange.to === window.to);
        const base = baseRange || window;
        const baseDays = datesBetween(base.from, base.to).length;
        if (compareRange && datesBetween(compareRange.from, compareRange.to).length !== baseDays) {
            throw new EvolutionError(`Os dois períodos precisam ter o mesmo número de dias (base: ${baseDays}).`, 400);
        }
        // Comparado padrão: os últimos dias fechados, com o mesmo tamanho da base.
        const compareWin = compareRange || { from: addDays(lastDay, -(baseDays - 1)), to: lastDay };

        const fetchFrom = [window.from, base.from, compareWin?.from || window.from].sort()[0];
        const rows = await dailyRows(ownerId, fetchFrom, lastDay);

        // Base = 30 dias antes do contrato: o guardado (enquanto ainda coleta, a prévia com o que já existe).
        const windowLive = totals(rows, window.from, window.to);
        const baselineTotals: PeriodTotals = row.status === 'pending' ? windowLive : {
            ...windowLive,
            daysWithData: Number(row.days_with_data), adsDays: Number(row.ads_days),
            revenue: Number(row.revenue || 0), visits: Number(row.visits || 0), orders: Number(row.orders || 0),
            adsInvestment: Number(row.ads_investment || 0), adsRevenue: Number(row.ads_revenue || 0),
            roas: row.roas === null ? null : Number(row.roas), tacos: row.tacos === null ? null : Number(row.tacos),
        };
        const before: PeriodTotals = isBaseline ? baselineTotals : totals(rows, base.from, base.to);
        const after = compareWin ? totals(rows, compareWin.from, compareWin.to) : null;
        const hasBeforeAds = before.adsDays > 0;
        const compare = (b: number | null, a: number | null, kind: 'percent' | 'points' = 'percent') => (after ? variation(b, a, kind) : null);
        const chartFrom = [base.from, compareWin?.from || base.from].sort()[0];
        const chartTo = [base.to, compareWin?.to || base.to].sort().pop()!;
        const zone = (d: string) => (compareWin && d >= compareWin.from && d <= compareWin.to ? 'compare' : d >= base.from && d <= base.to ? 'base' : null);

        return {
            client: { ownerId, name: acc.client_name || 'Cliente sem nome', plan: acc.plano, mlUserId: acc.ml_user_id },
            entryDate: entry, contractId: row.contract_id ?? null, lastDay, firstDataDate: firstData,
            daysWithUs: Math.max(0, Math.round((Date.parse(`${lastDay}T00:00:00Z`) - Date.parse(`${entry}T00:00:00Z`)) / 86_400_000) + 1),
            baseline: { status: row.status, frozenAt: row.frozen_at, attempts: row.attempts, window },
            periods: { base: { ...base, isBaseline }, compare: compareWin ? { ...compareWin, isDefault: !compareRange } : null },
            before, after, baselineTotals,
            variation: after ? {
                revenue: compare(before.daysWithData ? before.revenue : null, after.daysWithData ? after.revenue : null),
                visits: compare(before.daysWithData ? before.visits : null, after.daysWithData ? after.visits : null),
                adsInvestment: compare(hasBeforeAds ? before.adsInvestment : null, after.adsDays ? after.adsInvestment : null),
                adsRevenue: compare(hasBeforeAds ? before.adsRevenue : null, after.adsDays ? after.adsRevenue : null),
                roas: compare(before.roas, after.roas),
                tacos: compare(before.tacos, after.tacos, 'points'),
            } : null,
            daily: rows.filter((r) => r.metric_date >= chartFrom && r.metric_date <= chartTo).map((r) => ({
                date: r.metric_date, period: r.metric_date < entry ? 'before' : 'after', zone: zone(r.metric_date),
                revenue: Number(r.total_revenue || 0), visits: Number(r.visits || 0),
                adsInvestment: r.ads_collected_at ? Number(r.ads_investment || 0) : null,
                adsRevenue: r.ads_collected_at ? Number(r.ads_revenue || 0) : null,
            })),
            months: monthBuckets(entry, lastDay).map((m) => ({ ...m, totals: totals(rows, m.from, m.to) })),
        };
    }
}
