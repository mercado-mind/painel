import { supabase } from '../config/supabase';
import { fetchAllAuditRows } from './auditPagination';
import { discoverListingIdsForStatus, ListingSearchParams } from './listingIdDiscovery';
import { MLApiClient } from './mlApiClient';
import { isLosingCompetition } from './mlAuditDiagnosticRules';
import { MLTokenService } from './mlTokenService';

type ListingRow = { item_id: string };

export type AuditAccountDiagnostics = {
    catalogEligibility: string[];
    moderations: string[];
    competition: string[];
    fullLowHealth: string[];
};

async function chunks<T>(values: T[], size: number, work: (chunk: T[]) => Promise<void>): Promise<void> {
    for (let offset = 0; offset < values.length; offset += size) await work(values.slice(offset, offset + size));
}

async function optionalGet(url: string, accessToken: string): Promise<any | null> {
    try {
        return (await MLApiClient.get(url, { headers: { Authorization: `Bearer ${accessToken}` } })).data;
    } catch (error: any) {
        // O 429 sobe para a rodada, que respeita Retry-After e retoma depois.
        if (error?.response?.status === 429) throw error;
        return null;
    }
}

async function discoverFilteredIds(
    mlUserId: string,
    accessToken: string,
    params: ListingSearchParams,
): Promise<string[]> {
    const result = await discoverListingIdsForStatus({
        status: String(params.status || 'active'),
        params: Object.fromEntries(Object.entries(params).filter(([key]) => key !== 'status')),
        fetchPage: async pageParams => (await MLApiClient.get(
            `/users/${mlUserId}/items/search`,
            { params: pageParams, headers: { Authorization: `Bearer ${accessToken}` } },
        )).data,
    });
    return result.ids;
}

async function listingRows(
    ownerId: string,
    filters: (query: any) => any,
): Promise<ListingRow[]> {
    return fetchAllAuditRows<ListingRow>((from, to) => filters(
        supabase.from('ml_listings').select('item_id').eq('owner_id', ownerId),
    ).order('item_id', { ascending: true }).range(from, to));
}

export class MLAuditAccountDiagnosticsService {
    /** Executa somente os diagnósticos de conta aprovados, cobrindo todos os anúncios. */
    static async collect(ownerId: string): Promise<AuditAccountDiagnostics> {
        const { accessToken, mlUserId } = await MLTokenService.getValidAccessToken('', ownerId);
        const result: AuditAccountDiagnostics = {
            catalogEligibility: [], moderations: [], competition: [], fullLowHealth: [],
        };

        const [moderationRows, catalogRows, fullRows, catalogEligibleIds, poorThumbnailIds] = await Promise.all([
            listingRows(ownerId, query => query.in('status', ['under_review', 'paused'])),
            listingRows(ownerId, query => query.eq('status', 'active').eq('catalog_listing', true)),
            listingRows(ownerId, query => query.eq('status', 'active').eq('logistic_type', 'fulfillment')),
            discoverFilteredIds(mlUserId, accessToken, { status: 'active', tags: 'catalog_listing_eligible' }),
            discoverFilteredIds(mlUserId, accessToken, { status: 'active', tags: 'poor_quality_thumbnail' }),
        ]);
        result.catalogEligibility = [...new Set(catalogEligibleIds)];

        const moderationCandidates = [...new Set([
            ...moderationRows.map(row => row.item_id),
            ...poorThumbnailIds,
        ])];
        await chunks(moderationCandidates, 5, async chunk => {
            const rows = await Promise.all(chunk.map(async itemId => ({ itemId,
                data: await optionalGet(`/moderations/last_moderation/${itemId}-ITM`, accessToken) })));
            result.moderations.push(...rows.filter(row => row.data).map(row => row.itemId));
        });

        await chunks(catalogRows, 5, async chunk => {
            const rows = await Promise.all(chunk.map(async ({ item_id }) => ({ item_id,
                data: await optionalGet(`/items/${item_id}/price_to_win?version=v2`, accessToken) })));
            result.competition.push(...rows.filter(row => isLosingCompetition(row.data)).map(row => row.item_id));
        });

        await chunks(fullRows, 20, async chunk => {
            const ids = chunk.map(row => row.item_id);
            const details = await optionalGet(`/items?ids=${ids.join(',')}&attributes=id,health`, accessToken);
            for (const item of details || []) {
                if (item.body && Number(item.body.health || 0) < 0.3) result.fullLowHealth.push(item.body.id);
            }
        });

        return result;
    }
}
