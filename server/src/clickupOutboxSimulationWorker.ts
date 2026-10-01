import './config/env';
import { isDevelopmentOutboxSimulationEnabled } from './services/mlAuditFeature';
import { ClickUpOutboxSimulationService } from './services/clickupOutboxSimulationService';

if (!isDevelopmentOutboxSimulationEnabled()) {
    console.error('[CLICKUP-OUTBOX-SIM] Flag desligada ou banco não é DEV; worker não iniciado.');
    process.exit(0);
}

let closing = false;
const stop = () => { closing = true; };
process.once('SIGTERM', stop);
process.once('SIGINT', stop);

async function main(): Promise<void> {
    console.log('[CLICKUP-OUTBOX-SIM] Iniciado em modo simulado. Nenhuma request ao ClickUp será feita.');
    while (!closing) {
        const result = await ClickUpOutboxSimulationService.processBatch(20);
        if (result.claimed > 0) console.log(`[CLICKUP-OUTBOX-SIM] claimed=${result.claimed} `
            + `simulated=${result.simulated} failed=${result.failed}`);
        if (result.claimed === 0) await new Promise((resolve) => setTimeout(resolve, 2_000));
    }
}

main().catch((error) => { console.error('[CLICKUP-OUTBOX-SIM] Falha:', error); process.exitCode = 1; });
