/**
 * Evolução do cliente com a Mercado Mind: os 30 dias antes do início do contrato ("antes") comparados com os
 * 30 dias mais recentes ("agora"), ou com quaisquer dois períodos do mesmo tamanho.
 * Fonte única: ml_client_commerce_daily, a mesma tabela das Métricas do cliente (coleta inicial da conexão e
 * coleta diária). Sem tabela própria: tudo é somado na hora. Dia que falta nos períodos abertos vai para a mesma
 * fila de coleta (dispatchCommerceDates), e a tela se atualiza quando ele chega.
 */
import { supabase } from '../config/supabase';
import { previousLocalDate } from '../utils/commerceDaily';
import { dispatchCommerceDates } from '../commerceDailyDispatcher';
import {
    addDays, baselineState, baselineWindow, ContractLite, contractEntry, DailyMetrics, datesBetween, daysToFetch, MAX_DAYS_PER_REQUEST, monthBuckets, parsePeriod, totals, variation,
} from './clientEvolutionRules';

const DAILY_FIELDS = 'metric_date,total_revenue,visits,orders,ads_revenue,ads_investment,ads_collected_at';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;


/** Tempo máximo que a tela espera para colocar os dias na fila (Redis lento não trava a resposta). */
const DISPATCH_TIMEOUT_MS = 8000;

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

/** Pedidos de coleta em andamento ou que falharam, para os dias que faltam. */
async function jobStatus(ownerId: string, dates: string[]) {
    if (!dates.length) return { fetching: 0, failed: 0 };
    const rows = await fetchAll<any>((a, b) => supabase.from('ml_commerce_daily_jobs').select('metric_date,status')
        .eq('owner_id', ownerId).in('metric_date', dates).order('metric_date').range(a, b) as any);
    return {
        fetching: rows.filter((r) => ['queued', 'processing', 'retry'].includes(String(r.status))).length,
        failed: rows.filter((r) => r.status === 'failed').length,
    };
}

/** A coleta só grava no banco de produção; fora dele (homologação/DEV) a tela não pede dias. */
const PRODUCTION_PROJECT_REF = 'dhgvskszxuhtbjldbkel';
const collectsHere = () => String(process.env.SUPABASE_URL || '').includes(PRODUCTION_PROJECT_REF);

/** Coloca os dias na fila de coleta existente, sem deixar um Redis lento travar a tela. */
async function requestDays(ownerId: string, days: ReturnType<typeof daysToFetch>) {
    if (!collectsHere()) return null;
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), DISPATCH_TIMEOUT_MS); });
    try {
        const result = await Promise.race([dispatchCommerceDates(ownerId, days), timeout]);
        if (!result) console.error(`[EVOLUCAO] Fila de coleta sem resposta em ${DISPATCH_TIMEOUT_MS} ms para ${ownerId}.`);
        return result;
    } catch (error: any) {
        console.error(`[EVOLUCAO] Não foi possível pedir os dias de ${ownerId}:`, error?.message || error);
        return null;
    } finally {
        if (timer) clearTimeout(timer);
    }
}

/** Primeiro dia com dados coletados do cliente (antes dele, a tela bloqueia as datas). */
async function firstDataDate(ownerId: string) {
    const { data, error } = await supabase.from('ml_client_commerce_daily').select('metric_date')
        .eq('owner_id', ownerId).order('metric_date', { ascending: true }).limit(1).maybeSingle();
    if (error) throw error;
    return (data?.metric_date as string | undefined) || null;
}

export class ClientEvolutionService {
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
     * Tela "Evolução do cliente". Sem períodos: base = 30 dias antes do início do contrato e comparação = os
     * últimos dias fechados, com o mesmo tamanho. Com períodos (de/até), compara quaisquer dois intervalos iguais.
     */
    static async view(ownerId: string, periods: { baseFrom?: unknown; baseTo?: unknown; compareFrom?: unknown; compareTo?: unknown } = {}) {
        if (!UUID_RE.test(ownerId)) throw new EvolutionError('Cliente inválido.', 404);
        const acc = await account(ownerId);
        if (!acc?.ml_user_id) throw new EvolutionError('Cliente sem Mercado Livre conectado.', 404);
        const contract = await contractStart(ownerId);
        if (!contract) throw new EvolutionError('Este cliente não tem contrato cadastrado. A evolução começa na data de início do contrato: cadastre o contrato para ver a comparação.', 404);
        const entry = contract.date;
        const window = baselineWindow(entry);
        const lastDay = previousLocalDate();
        let baseRange: { from: string; to: string } | null;
        let compareRange: { from: string; to: string } | null;
        try {
            baseRange = parsePeriod(periods.baseFrom, periods.baseTo, lastDay);
            compareRange = parsePeriod(periods.compareFrom, periods.compareTo, lastDay);
        } catch (error: any) {
            throw new EvolutionError(error.message, error.status || 400);
        }
        const firstData = await firstDataDate(ownerId);
        // Períodos escolhidos: só a partir do primeiro dia com dados (a base padrão, 30 dias antes do contrato,
        // pode ser anterior: esses dias são pedidos à coleta) e os dois com o mesmo número de dias.
        const isBaseline = !baseRange || (baseRange.from === window.from && baseRange.to === window.to);
        for (const [name, r] of [['base', isBaseline ? null : baseRange], ['comparado', compareRange]] as const) {
            if (r && (!firstData || r.from < firstData)) {
                throw new EvolutionError(firstData ? `Não temos dados deste cliente antes de ${firstData.split('-').reverse().join('/')}. Escolha o período ${name} a partir dessa data.` : 'Ainda não temos dados coletados deste cliente.', 400);
            }
        }
        const base = baseRange || window;
        const baseDays = datesBetween(base.from, base.to).length;
        if (compareRange && datesBetween(compareRange.from, compareRange.to).length !== baseDays) {
            throw new EvolutionError(`Os dois períodos precisam ter o mesmo número de dias (base: ${baseDays}).`, 400);
        }
        const compareWin = compareRange || { from: addDays(lastDay, -(baseDays - 1)), to: lastDay };

        const fetchFrom = [window.from, base.from, compareWin.from].sort()[0];
        const rows = await dailyRows(ownerId, fetchFrom, lastDay);

        // Dias que faltam nos períodos abertos: pede à coleta (mesma fila das Métricas), no máximo um lote por abertura.
        const have = {
            commerce: new Set(rows.map((r) => r.metric_date)),
            advertising: new Set(rows.filter((r) => r.ads_collected_at).map((r) => r.metric_date)),
        };
        const missing = daysToFetch([base, compareWin], have, lastDay);
        const requested = missing.length ? await requestDays(ownerId, missing.slice(0, MAX_DAYS_PER_REQUEST)) : null;
        const jobs = await jobStatus(ownerId, missing.map((m) => m.date));
        const windowTotals = totals(rows, window.from, window.to);
        const windowMissing = daysToFetch([window], have, lastDay).map((m) => m.date);
        const windowJobs = await jobStatus(ownerId, windowMissing);

        const before = totals(rows, base.from, base.to);
        const after = totals(rows, compareWin.from, compareWin.to);
        const hasBeforeAds = before.adsDays > 0;
        const compare = (b: number | null, a: number | null, kind: 'percent' | 'points' = 'percent') => variation(b, a, kind);
        const chartFrom = [base.from, compareWin.from].sort()[0];
        const chartTo = [base.to, compareWin.to].sort().pop()!;
        const zone = (d: string) => (d >= compareWin.from && d <= compareWin.to ? 'compare' : d >= base.from && d <= base.to ? 'base' : null);

        return {
            client: { ownerId, name: acc.client_name || 'Cliente sem nome', plan: acc.plano, mlUserId: acc.ml_user_id },
            entryDate: entry, contractId: contract.contractId, lastDay, firstDataDate: firstData,
            daysWithUs: Math.max(0, Math.round((Date.parse(`${lastDay}T00:00:00Z`) - Date.parse(`${entry}T00:00:00Z`)) / 86_400_000) + 1),
            baseline: { status: baselineState(windowTotals, windowJobs.fetching), window },
            collection: {
                missingDays: missing.length, fetching: jobs.fetching, failed: jobs.failed,
                eligible: requested ? requested.eligible : null, queuedNow: requested?.queued ?? 0,
            },
            periods: { base: { ...base, isBaseline }, compare: { ...compareWin, isDefault: !compareRange } },
            before, after, baselineTotals: windowTotals,
            variation: {
                revenue: compare(before.daysWithData ? before.revenue : null, after.daysWithData ? after.revenue : null),
                visits: compare(before.daysWithData ? before.visits : null, after.daysWithData ? after.visits : null),
                adsInvestment: compare(hasBeforeAds ? before.adsInvestment : null, after.adsDays ? after.adsInvestment : null),
                adsRevenue: compare(hasBeforeAds ? before.adsRevenue : null, after.adsDays ? after.adsRevenue : null),
                roas: compare(before.roas, after.roas),
                tacos: compare(before.tacos, after.tacos, 'points'),
            },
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
