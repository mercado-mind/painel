import './config/env';
import { redis } from './config/redis';
import { dispatchCommerceDaily } from './commerceDailyDispatcher';
import { closeCommerceDailyQueue } from './queues/commerceDailyQueue';
import { ClickUpReconciliationService } from './services/clickupReconciliationService';
import { isSundayInSaoPaulo, isWeeklySnapshotDayInSaoPaulo } from './utils/dailyAutomation';
import { runWeeklyItemSnapshot } from './weeklyItemSnapshot';

async function main(): Promise<number> {
    const failures: Array<{ task: string; error: string }> = [];

    try {
        const dispatched = await dispatchCommerceDaily();
        console.log(`[DAILY-AUTOMATION] Commerce: ${dispatched} clientes avaliados para enfileiramento.`);
    } catch (error: any) {
        failures.push({ task: 'commerce', error: error?.message || String(error) });
        console.error('[DAILY-AUTOMATION] Falha ao distribuir Commerce Daily:', error);
    }

    const fullScan = isSundayInSaoPaulo();
    try {
        console.log(`[DAILY-AUTOMATION] ClickUp: iniciando reconciliacao ${fullScan ? 'FULL' : 'INCREMENTAL'} em modo APPLY.`);
        const result = await ClickUpReconciliationService.run({ dryRun: false, fullScan });
        console.log('[DAILY-AUTOMATION] ClickUp:', JSON.stringify({
            runId: result.runId,
            status: result.status,
            scanMode: result.scanMode,
            totals: result.totals,
            failures: result.reports.filter(report => report.error).map(report => ({
                list_id: report.list_id,
                client_name: report.client_name,
                error: report.error,
            })),
        }));
        if (result.status === 'completed_with_errors') {
            failures.push({ task: 'clickup', error: 'Reconciliação concluída com erros.' });
        }
    } catch (error: any) {
        failures.push({ task: 'clickup', error: error?.message || String(error) });
        console.error('[DAILY-AUTOMATION] Falha fatal na reconciliação ClickUp:', error);
    }

    // Desligável com WEEKLY_ITEM_SNAPSHOT_ENABLED=false, sem novo deploy.
    if (isWeeklySnapshotDayInSaoPaulo() && process.env.WEEKLY_ITEM_SNAPSHOT_ENABLED !== 'false') {
        try {
            if (await runWeeklyItemSnapshot()) {
                failures.push({ task: 'weekly-snapshot', error: 'Foto semanal por item incompleta (ver RESUMO).' });
            }
        } catch (error: any) {
            failures.push({ task: 'weekly-snapshot', error: error?.message || String(error) });
            console.error('[DAILY-AUTOMATION] Falha na foto semanal por item:', error);
        }
    }

    console.log('[DAILY-AUTOMATION] Resumo:', JSON.stringify({ status: failures.length ? 'failed' : 'completed', failures }));
    return failures.length ? 1 : 0;
}

main()
    .then(async exitCode => {
        await closeCommerceDailyQueue();
        redis.disconnect();
        process.exit(exitCode);
    })
    .catch(async error => {
        console.error('[DAILY-AUTOMATION] Falha inesperada:', error);
        await closeCommerceDailyQueue();
        redis.disconnect();
        process.exit(1);
    });
