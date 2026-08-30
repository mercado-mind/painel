import { supabase } from './config/supabase';
import { randomUUID } from 'node:crypto';
import { redis } from './config/redis';
import { MLApiClient } from './services/mlApiClient';
import { MLTokenService } from './services/mlTokenService';
import { flushObservability, installAxiosObservability, runWithObservabilityContext } from './utils/observability';

async function main() {
    installAxiosObservability();
    const now = new Date().toISOString();
    const { data: accounts, error } = await supabase
        .from('ml_tokens')
        .select('owner_id, ml_user_id, expires_at, refresh_fail_count')
        .lt('refresh_fail_count', 3)
        .gt('expires_at', now)
        .order('expires_at', { ascending: false })
        .limit(1);

    if (error) throw new Error(`Falha ao selecionar conta DEV: ${error.message}`);
    const account = accounts?.[0];
    if (!account) throw new Error('Nenhuma conta DEV com token válido foi encontrada.');

    const result = await runWithObservabilityContext({
        request_id: `gateway-live-probe:${Date.now()}`,
        owner_id: account.owner_id,
        route: 'probe:gateway-live-read',
        method: 'GET',
        operation_id: randomUUID(),
        operation_type: 'GATEWAY_LIVE_READ_PROBE',
        execution_class: 'DIRECT',
        priority: 'P2',
        estimated_requests: 2,
        actual_requests: 0,
    }, async () => {
        const { accessToken, mlUserId } = await MLTokenService.getValidAccessToken(
            account.owner_id,
            account.owner_id,
        );
        const headers = { Authorization: `Bearer ${accessToken}` };
        const user = await MLApiClient.get('/users/me', { headers });
        const listings = await MLApiClient.get(
            `/users/${mlUserId}/items/search?status=active&limit=1`,
            { headers },
        );

        return {
            authenticatedUserMatches: String(user.data?.id) === String(mlUserId),
            listingReadSucceeded: Array.isArray(listings.data?.results),
            returnedListingCount: listings.data?.results?.length || 0,
        };
    });

    console.log('[GATEWAY-LIVE-PROBE]', JSON.stringify(result));
}

main()
    .catch((error) => {
        console.error('[GATEWAY-LIVE-PROBE] Falha:', error?.message || error);
        process.exitCode = 1;
    })
    .finally(async () => {
        await flushObservability();
        await redis.quit().catch(() => undefined);
        process.exit(process.exitCode || 0);
    });
