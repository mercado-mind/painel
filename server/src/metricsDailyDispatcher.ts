import dotenv from 'dotenv';
import fs from 'node:fs';
dotenv.config();

import { MetricsDailyRunService, previousLocalDate } from './services/metricsDailyRunService';
import { MetricsDailySnapshotService } from './services/metricsDailySnapshotService';

const output = (value: boolean) => {
    if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `should_run=${value}\n`);
};

async function main() {
    let acquired = false;
    try {
        const metricDate = process.env.METRICS_DATE || previousLocalDate();
        acquired = await MetricsDailyRunService.acquire(metricDate);
        output(acquired);
        if (!acquired) return;
        const count = await MetricsDailySnapshotService.dispatch(metricDate);
        await MetricsDailyRunService.heartbeat(metricDate);
        console.log(`[METRICS-DISPATCHER] ${count} snapshot(s) enfileirados para ${metricDate}.`);
    } catch (error) {
        output(false);
        throw error;
    }
}

main().then(() => process.exit(0)).catch(error => {
    console.error('[METRICS-DISPATCHER] Falha:', error);
    process.exit(1);
});
