import './config/env';
import { getDevelopmentPilotDeliveryOwner } from './services/mlAuditFeature';

const pilotOwnerId = getDevelopmentPilotDeliveryOwner();
if (!pilotOwnerId) {
    console.error('[CLICKUP-OUTBOX-PILOT] Travas incompletas; worker real não iniciado.');
    process.exit(0);
}

let closing = false;
const stop = () => { closing = true; };
process.once('SIGTERM', stop);
process.once('SIGINT', stop);

async function main(): Promise<void> {
    const { ClickUpOutboxDeliveryService } = await import('./services/clickupOutboxDeliveryService');
    console.log(`[CLICKUP-OUTBOX-PILOT] Iniciado exclusivamente para owner=${pilotOwnerId}.`);
    while (!closing) {
        const result = await ClickUpOutboxDeliveryService.processOne(pilotOwnerId);
        if (result.claimed) console.log(`[CLICKUP-OUTBOX-PILOT] delivered=${result.delivered} `
            + `retried=${result.retried} dead=${result.dead}`);
        if (!result.claimed) await new Promise((resolve) => setTimeout(resolve, 2_000));
    }
}

main().catch((error) => { console.error('[CLICKUP-OUTBOX-PILOT] Falha:', error); process.exitCode = 1; });
