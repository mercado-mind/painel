import dotenv from 'dotenv';
import fs from 'node:fs';
dotenv.config();

import { dateRangeEndingAt, MetricsDailyRunService, previousLocalDate } from './services/metricsDailyRunService';
import { MetricsDailySnapshotService } from './services/metricsDailySnapshotService';

const output = (value: boolean) => {
    if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `should_run=${value}\n`);
};

async function main() {
    let acquired = false;
    try {
        const metricDate = process.env.METRICS_DATE || previousLocalDate();
        const backfillDays = Math.min(90, Math.max(1, Number(process.env.METRICS_BACKFILL_DAYS) || 1));
        acquired = await MetricsDailyRunService.acquire(metricDate, backfillDays > 1);
        output(acquired);
        if (!acquired) return;
        let count = 0;
        for (const date of dateRangeEndingAt(metricDate, backfillDays)) {
            count += await MetricsDailySnapshotService.dispatch(date);
        }
        await MetricsDailyRunService.heartbeat(metricDate);
        console.log(`[METRICS-DISPATCHER] ${count} snapshot(s) enfileirados até ${metricDate} (${backfillDays} dias verificados).`);
    } catch (error) {
        output(false);
        throw error;
    }
}

main().then(() => process.exit(0)).catch(error => {
    console.error('[METRICS-DISPATCHER] Falha:', error);
    process.exit(1);
});
