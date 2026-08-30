import { supabase } from "../config/supabase";
import { distributedSingleFlight } from "../utils/distributedSingleFlight";
import { logSystemEvent } from "../utils/logger";
import { MLApiClient } from "./mlApiClient";
import { MLTokenService } from "./mlTokenService";

type HealthSnapshot = {
    item_id: string;
    owner_id: string;
    health_score: number;
    health_level: string;
    health_pending_titles: string[];
    experience_color: string;
    experience_value: number;
    experience_summary: string;
    last_updated: string;
};

export type HealthRefreshResult = {
    requested: number;
    eligible: number;
    skippedFresh: number;
    refreshed: number;
    unsupported: number;
};

const HEALTH_TTL_MS = 24 * 60 * 60 * 1000;
const HEALTH_TTL_SECONDS = HEALTH_TTL_MS / 1000;

function isLegacyPartialSnapshot(row: any): boolean {
    return row.experience_color === 'gray'
        && Number(row.experience_value) === 0
        && row.experience_summary === 'Sem problemas';
}

function pendingTitles(performance: any): string[] {
    return (performance?.buckets || []).flatMap((bucket: any) =>
        (bucket.variables || [])
            .filter((variable: any) => variable.status !== 'COMPLETED')
            .map((variable: any) => {
                const rule = (variable.rules || []).find(
                    (candidate: any) => candidate.status !== 'COMPLETED' && candidate.wordings?.link,
                );
                return JSON.stringify({
                    title: variable.title,
                    link: rule?.wordings?.link || null,
                });
            }),
    );
}

async function optionalMLGet(url: string, accessToken: string): Promise<any | null> {
    try {
        const response = await MLApiClient.get(url, {
            headers: { Authorization: `Bearer ${accessToken}` },
        });
        return response.data;
    } catch (error: any) {
        // 404 means that this Health resource is not available for the item.
        // A 400 is a malformed request and must fail the job instead of being
        // persisted as a valid, partial snapshot.
        if (error.response?.status === 404) return null;
        throw error;
    }
}

export class MLHealthRefreshService {
    /** Atualiza somente o cache de Health. Não executa auditoria nem cria tarefas. */
    static async refreshBatch(ownerId: string, requestedItemIds: string[]): Promise<HealthRefreshResult> {
        const itemIds = Array.from(new Set(requestedItemIds.filter(Boolean))).slice(0, 50);
        const baseResult: HealthRefreshResult = {
            requested: itemIds.length,
            eligible: 0,
            skippedFresh: 0,
            refreshed: 0,
            unsupported: 0,
        };
        if (itemIds.length === 0) return baseResult;

        const { data: listings, error: listingsError } = await supabase
            .from('ml_listings')
            .select('item_id')
            .eq('owner_id', ownerId)
            .eq('status', 'active')
            .eq('catalog_listing', false)
            .in('item_id', itemIds);
        if (listingsError) throw listingsError;

        const eligibleIds = (listings || []).map((item) => item.item_id);
        baseResult.eligible = eligibleIds.length;
        if (eligibleIds.length === 0) return baseResult;

        const cutoff = new Date(Date.now() - HEALTH_TTL_MS).toISOString();
        const { data: freshRows, error: freshError } = await supabase
            .from('ml_item_health_cache')
            .select('item_id, experience_color, experience_value, experience_summary')
            .eq('owner_id', ownerId)
            .gte('last_updated', cutoff)
            .in('item_id', eligibleIds);
        if (freshError) throw freshError;

        const freshIds = new Set(
            (freshRows || [])
                .filter((item) => !isLegacyPartialSnapshot(item))
                .map((item) => item.item_id),
        );
        const staleIds = eligibleIds.filter((itemId) => !freshIds.has(itemId));
        baseResult.skippedFresh = eligibleIds.length - staleIds.length;
        if (staleIds.length === 0) return baseResult;

        // O token só é buscado quando existe trabalho externo real.
        const { accessToken } = await MLTokenService.getValidAccessToken('', ownerId);
        const snapshots: HealthSnapshot[] = [];

        for (let offset = 0; offset < staleIds.length; offset += 5) {
            const chunk = staleIds.slice(offset, offset + 5);
            const chunkResults = await Promise.all(chunk.map(async (itemId) => {
                const result = await distributedSingleFlight<HealthSnapshot | null>(
                    // v2 invalidates partial results produced before locale became mandatory.
                    `ml:item-health:v2:${ownerId}:${itemId}`,
                    async () => {
                        const [performance, experience] = await Promise.all([
                            optionalMLGet(`/item/${itemId}/performance`, accessToken),
                            optionalMLGet(
                                `/reputation/items/${itemId}/purchase_experience/integrators?locale=pt_BR`,
                                accessToken,
                            ),
                        ]);
                        // Never mark a partial Health response as fresh for 24 hours.
                        if (!performance || !experience) return null;

                        return {
                            item_id: itemId,
                            owner_id: ownerId,
                            health_score: performance?.score || 0,
                            health_level: performance?.level_wording || performance?.level || 'Básica',
                            health_pending_titles: pendingTitles(performance),
                            experience_color: experience?.reputation?.color || 'gray',
                            experience_value: experience?.reputation?.value || 0,
                            experience_summary: experience?.metrics_details?.problems?.[0]?.level_three?.title?.text
                                || experience?.title?.text
                                || 'Sem problemas',
                            last_updated: new Date().toISOString(),
                        };
                    },
                    {
                        resultTtlSeconds: HEALTH_TTL_SECONDS,
                        lockTtlSeconds: 60,
                        waitTimeoutMs: 45_000,
                        pollIntervalMs: 150,
                    },
                );
                return result.value;
            }));

            for (const snapshot of chunkResults) {
                if (snapshot) snapshots.push(snapshot);
                else baseResult.unsupported += 1;
            }
        }

        if (snapshots.length > 0) {
            const { error: upsertError } = await supabase
                .from('ml_item_health_cache')
                .upsert(snapshots, { onConflict: 'item_id,owner_id' });
            if (upsertError) throw upsertError;
        }

        baseResult.refreshed = snapshots.length;
        await logSystemEvent('info', `Refresh de Health concluído para ${ownerId}`, {
            ownerId,
            ...baseResult,
        });
        return baseResult;
    }
}
