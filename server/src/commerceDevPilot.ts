import './config/env';
import { redis } from './config/redis';
import { runCommerceDaily } from './commerceDaily';

async function main() {
    const ownerId = process.env.COMMERCE_DEV_PILOT_OWNER_ID;
    const metricDate = process.env.COMMERCE_DEV_PILOT_DATE;
    const client = process.env.COMMERCE_DEV_PILOT_ML_USER_ID;
    if (!ownerId || !metricDate || !client) throw new Error('Defina dono, data e ML user ID do piloto DEV.');
    return runCommerceDaily({ ownerId, metricDate, client, devPilot: true, throwOnFailure: true });
}

main().then(async () => {
    redis.disconnect(); process.exit(0);
}).catch(error => {
    console.error('[COMMERCE-DEV-PILOT] Falha:', error instanceof Error ? error.message : String(error));
    redis.disconnect(); process.exit(1);
});
