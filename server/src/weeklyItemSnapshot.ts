import './config/env';
import { supabase } from './config/supabase';
import { redis } from './config/redis';
import { eligibleAccounts } from './commerceDaily';
import { MLTokenService } from './services/mlTokenService';
import { MLMetricsService } from './services/mlMetricsService';
import { MLPromotionService } from './services/mlPromotionService';
import { previousLocalDate } from './utils/commerceDaily';
import { WeeklyWindow, weeklyWindows } from './utils/weeklyItemSnapshot';

// Fase 2 do relatório semanal: grava a curva ABC por item (janela atual e
// anterior de 7 dias) e a foto das promoções de cada conta de Gestão ativa.
// Só lê o Mercado Livre e só escreve nas tabelas ml_item_abc_weekly e
// ml_item_promotion_weekly; nada do painel existente é alterado.

const ACTIVE_PROMOTION_STATUSES = new Set(['started', 'active', 'pending', 'programmed']);
const UPSERT_CHUNK = 500;

async function upsertChunks(table: string, rows: Record<string, unknown>[], onConflict: string) {
    for (let index = 0; index < rows.length; index += UPSERT_CHUNK) {
        const { error } = await supabase.from(table).upsert(rows.slice(index, index + UPSERT_CHUNK), { onConflict });
        if (error) throw error;
    }
}

async function saveAbcWindow(ownerId: string, accessToken: string, mlUserId: string, window: WeeklyWindow) {
    const report = await MLMetricsService.getABCReport(accessToken, mlUserId, window.periodStart, window.periodEnd);
    const now = new Date().toISOString();
    await upsertChunks('ml_item_abc_weekly', report.rows.map(row => ({
        owner_id: ownerId, period_start: window.periodStart, period_end: window.periodEnd,
        item_id: row.item_id, title: row.title, revenue: row.revenue, orders: row.orders, units: row.units,
        revenue_share: Math.round(row.revenue_share * 10_000) / 10_000,
        cumulative_share: Math.round(row.cumulative_share * 10_000) / 10_000,
        ranking: row.ranking, curve: row.curve, collected_at: now,
    })), 'owner_id,period_end,item_id');
    // Só depois de gravar, remove o item que saiu da janela: a tabela nunca fica vazia no meio.
    const { error } = await supabase.from('ml_item_abc_weekly').delete()
        .eq('owner_id', ownerId).eq('period_end', window.periodEnd).lt('collected_at', now);
    if (error) throw error;
    return report.rows.length;
}

async function savePromotions(ownerId: string, accessToken: string, snapshotDate: string) {
    const promotions = await MLPromotionService.listPromotions(ownerId, ownerId);
    const rows: Record<string, unknown>[] = [];
    const now = new Date().toISOString();
    for (const promotion of promotions) {
        if (!ACTIVE_PROMOTION_STATUSES.has(String(promotion.status || ''))) continue;
        const { results } = await MLPromotionService.listPromotionItems(
            ownerId, ownerId, String(promotion.id), String(promotion.type), accessToken,
        );
        for (const item of results) {
            if (!ACTIVE_PROMOTION_STATUSES.has(String(item.status || ''))) continue;
            const price = Number(item.price ?? item.new_price);
            const originalPrice = Number(item.original_price);
            rows.push({
                owner_id: ownerId, snapshot_date: snapshotDate, item_id: String(item.id),
                promotion_id: String(promotion.id), promotion_type: String(promotion.type || ''),
                promotion_name: promotion.name || null, item_status: String(item.status || ''),
                price: price > 0 ? price : null, original_price: originalPrice > 0 ? originalPrice : null,
                start_date: item.start_date || promotion.start_date || null,
                finish_date: item.end_date || promotion.finish_date || null, collected_at: now,
            });
        }
    }
    await upsertChunks('ml_item_promotion_weekly', rows, 'owner_id,snapshot_date,item_id,promotion_id');
    const { error } = await supabase.from('ml_item_promotion_weekly').delete()
        .eq('owner_id', ownerId).eq('snapshot_date', snapshotDate).lt('collected_at', now);
    if (error) throw error;
    return rows.length;
}

export async function runWeeklyItemSnapshot(options: { endDate?: string; ownerId?: string } = {}): Promise<number> {
    const endDate = options.endDate || process.env.WEEKLY_SNAPSHOT_END_DATE || previousLocalDate();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(endDate)) throw new Error('WEEKLY_SNAPSHOT_END_DATE deve usar YYYY-MM-DD.');
    const ownerId = options.ownerId || process.env.WEEKLY_SNAPSHOT_OWNER_ID || undefined;
    const windows = weeklyWindows(endDate);
    const accounts = await eligibleAccounts(ownerId);
    console.log(`[WEEKLY-SNAPSHOT] ${accounts.length} contas de Gestão para janelas até ${endDate}.`);
    const failures: string[] = [];
    for (const account of accounts) {
        const name = String(account.client_name || account.ml_user_id);
        try {
            const token = await MLTokenService.getValidAccessToken(account.owner_id, account.owner_id);
            const abcCounts: number[] = [];
            for (const window of windows) {
                abcCounts.push(await saveAbcWindow(String(account.owner_id), token.accessToken, token.mlUserId, window));
            }
            const promoCount = await savePromotions(String(account.owner_id), token.accessToken, endDate);
            console.log(`[WEEKLY-SNAPSHOT] OK ${name}: ABC ${abcCounts.join('/')} itens, ${promoCount} itens em promoção.`);
        } catch (error: any) {
            const message = error?.response?.data?.message || error?.message || String(error);
            failures.push(`${name}: ${message}`);
            console.error(`[WEEKLY-SNAPSHOT] FALHA ${name}: ${message}`);
        }
    }
    console.log('[WEEKLY-SNAPSHOT] RESUMO', JSON.stringify({ endDate, windows, accounts: accounts.length, failures }));
    return failures.length ? 1 : 0;
}

if (require.main === module) {
    runWeeklyItemSnapshot().then(exitCode => { redis.disconnect(); process.exit(exitCode); }).catch(error => {
        console.error('[WEEKLY-SNAPSHOT] Falha fatal:', error?.message || error);
        redis.disconnect();
        process.exit(1);
    });
}
