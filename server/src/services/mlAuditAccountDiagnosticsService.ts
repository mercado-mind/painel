import { supabase } from '../config/supabase';
import { MLApiClient } from './mlApiClient';
import { MLTokenService } from './mlTokenService';
import { hasPriceDivergence, isLosingCompetition } from './mlAuditDiagnosticRules';

export type AuditAccountDiagnostics = {
    moderations: string[];
    competition: string[];
    categoryDivergence: string[];
    fullLowHealth: string[];
    priceDivergence: string[];
};

async function chunks<T>(values: T[], size: number, work: (chunk: T[]) => Promise<void>): Promise<void> {
    for (let offset = 0; offset < values.length; offset += size) await work(values.slice(offset, offset + size));
}

async function optionalGet(url: string, accessToken: string): Promise<any | null> {
    try {
        return (await MLApiClient.get(url, { headers: { Authorization: `Bearer ${accessToken}` } })).data;
    } catch (error: any) {
        if (error?.response?.status === 429) throw error;
        return null;
    }
}

export class MLAuditAccountDiagnosticsService {
    /** Mirrors the bounded legacy account checks, but never writes ClickUp tasks. */
    static async collect(ownerId: string): Promise<AuditAccountDiagnostics> {
        const { accessToken, mlUserId } = await MLTokenService.getValidAccessToken('', ownerId);
        const result: AuditAccountDiagnostics = {
            moderations: [], competition: [], categoryDivergence: [], fullLowHealth: [], priceDivergence: [],
        };

        const [moderationRows, catalogRows, recentRows, fullRows, pricingRows] = await Promise.all([
            supabase.from('ml_listings').select('item_id').eq('owner_id', ownerId)
                .in('status', ['under_review', 'paused']).limit(50),
            supabase.from('ml_listings').select('item_id').eq('owner_id', ownerId)
                .eq('catalog_listing', true).limit(20),
            supabase.from('ml_listings').select('item_id').eq('owner_id', ownerId)
                .eq('status', 'active').order('date_created', { ascending: false }).limit(20),
            supabase.from('ml_listings').select('item_id').eq('owner_id', ownerId)
                .eq('status', 'active').eq('logistic_type', 'fulfillment').limit(50),
            supabase.from('item_pricing').select('item_id,final_price').eq('owner_id', ownerId).limit(100),
        ]);
        for (const query of [moderationRows, catalogRows, recentRows, fullRows, pricingRows]) {
            if (query.error) throw query.error;
        }

        const poorThumbnail = await optionalGet(
            `/users/${mlUserId}/items/search?status=active&tags=poor_quality_thumbnail&limit=50`, accessToken);
        const moderationCandidates = Array.from(new Set([
            ...(moderationRows.data || []).map((row) => row.item_id),
            ...(poorThumbnail?.results || []),
        ])).slice(0, 50).map((item_id) => ({ item_id }));
        await chunks(moderationCandidates, 5, async (chunk) => {
            const rows = await Promise.all(chunk.map(async ({ item_id }) => ({ item_id,
                data: await optionalGet(`/moderations/last_moderation/${item_id}-ITM`, accessToken) })));
            result.moderations.push(...rows.filter((row) => row.data).map((row) => row.item_id));
        });

        await chunks(catalogRows.data || [], 5, async (chunk) => {
            const rows = await Promise.all(chunk.map(async ({ item_id }) => ({ item_id,
                data: await optionalGet(`/items/${item_id}/price_to_win?version=v2`, accessToken) })));
            result.competition.push(...rows.filter((row) => isLosingCompetition(row.data)).map((row) => row.item_id));
        });

        const recentIds = (recentRows.data || []).map((row) => row.item_id);
        const recentDetails = recentIds.length
            ? await optionalGet(`/items?ids=${recentIds.join(',')}&attributes=id,title,category_id`, accessToken) : [];
        for (const item of recentDetails || []) {
            const row = item.body;
            if (!row?.title || !row.category_id) continue;
            const predictions = await optionalGet(
                `/sites/MLB/domain_discovery/search?q=${encodeURIComponent(row.title)}`, accessToken);
            if (predictions?.[0]?.category_id && predictions[0].category_id !== row.category_id) {
                result.categoryDivergence.push(row.id);
            }
        }

        await chunks(fullRows.data || [], 20, async (chunk) => {
            const ids = chunk.map((row) => row.item_id);
            const details = await optionalGet(`/items?ids=${ids.join(',')}&attributes=id,health`, accessToken);
            for (const item of details || []) {
                if (item.body && Number(item.body.health || 0) < 0.3) result.fullLowHealth.push(item.body.id);
            }
        });

        await chunks(pricingRows.data || [], 10, async (chunk) => {
            const rows = await Promise.all(chunk.map(async (row) => ({ row,
                data: await optionalGet(`/items/${row.item_id}/prices`, accessToken) })));
            for (const { row, data } of rows) {
                if (data && hasPriceDivergence(row.final_price, data.prices?.map((price: any) => price.amount) || [])) {
                    result.priceDivergence.push(row.item_id);
                }
            }
        });

        return result;
    }
}
