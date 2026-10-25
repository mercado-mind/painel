import './config/env';
import { supabase } from './config/supabase';
import { redis } from './config/redis';
import { eligibleAccounts } from './commerceDaily';
import { MLTokenService } from './services/mlTokenService';
import { MLMetricsService } from './services/mlMetricsService';
import { itemSalesDatesToCollect } from './utils/itemSalesDaily';
import { runWithObservabilityContext } from './utils/observability';

// Vendas por item e por dia (fase 2 do relatório semanal). Roda num cron próprio,
// de madrugada, na fila de menor prioridade do gateway do ML. O ritmo vem de
// ML_GLOBAL_MIN_INTERVAL_MS no serviço do cron (1000 ms = 1 chamada por segundo).
// Só lê o Mercado Livre e só escreve em ml_item_sales_daily.

const UPSERT_CHUNK = 500;

async function saveDay(ownerId: string, accessToken: string, mlUserId: string, metricDate: string) {
    // Mesma conta do export da curva ABC, num período de um dia.
    const report = await MLMetricsService.getABCReport(accessToken, mlUserId, metricDate, metricDate);
    const now = new Date().toISOString();
    const rows = report.rows.map(row => ({
        owner_id: ownerId, metric_date: metricDate, item_id: row.item_id, title: row.title,
        revenue: row.revenue, units: row.units, orders: row.orders, collected_at: now,
    }));
    for (let index = 0; index < rows.length; index += UPSERT_CHUNK) {
        const { error } = await supabase.from('ml_item_sales_daily')
            .upsert(rows.slice(index, index + UPSERT_CHUNK), { onConflict: 'owner_id,metric_date,item_id' });
        if (error) throw error;
    }
    // Só depois de gravar remove o item que deixou de ter venda no dia (devolução total).
    const { error } = await supabase.from('ml_item_sales_daily').delete()
        .eq('owner_id', ownerId).eq('metric_date', metricDate).lt('collected_at', now);
    if (error) throw error;
    return rows.length;
}

export async function runItemSalesDaily(): Promise<number> {
    const backfillDays = Math.min(60, Math.max(0, Number(process.env.ITEM_SALES_BACKFILL_DAYS) || 0));
    const dates = itemSalesDatesToCollect(new Date(), backfillDays);
    const accounts = await eligibleAccounts(process.env.ITEM_SALES_OWNER_ID || undefined);
    console.log(`[ITEM-SALES] ${accounts.length} contas de Gestão, dias ${dates[0]} a ${dates.at(-1)}.`);
    const failures: string[] = [];
    for (const account of accounts) {
        const name = String(account.client_name || account.ml_user_id);
        try {
            const token = await MLTokenService.getValidAccessToken(account.owner_id, account.owner_id);
            let items = 0;
            for (const metricDate of dates) {
                items += await saveDay(String(account.owner_id), token.accessToken, token.mlUserId, metricDate);
            }
            console.log(`[ITEM-SALES] OK ${name}: ${items} linhas item/dia.`);
        } catch (error: any) {
            const message = error?.response?.data?.message || error?.message || String(error);
            failures.push(`${name}: ${message}`);
            console.error(`[ITEM-SALES] FALHA ${name}: ${message}`);
        }
    }
    console.log('[ITEM-SALES] RESUMO', JSON.stringify({ dates, accounts: accounts.length, failures }));
    return failures.length ? 1 : 0;
}

if (require.main === module) {
    runWithObservabilityContext({
        request_id: `item-sales-daily:${Date.now()}`,
        route: 'cron:item-sales-daily',
        method: 'JOB',
        execution_class: 'BACKGROUND_HEAVY',
        priority: 'P4',
    }, runItemSalesDaily).then(exitCode => { redis.disconnect(); process.exit(exitCode); }).catch(error => {
        console.error('[ITEM-SALES] Falha fatal:', error?.message || error);
        redis.disconnect();
        process.exit(1);
    });
}
