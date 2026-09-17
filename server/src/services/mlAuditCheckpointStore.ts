import { supabase } from '../config/supabase';

export interface AuditListingCheckpoint {
    id: string;
    owner_id: string;
    item_id: string;
    health_last_checked_at: string | null;
    health_check_attempts: number;
}

export interface ClaimAuditRoundInput {
    runId: string;
    ownerId: string;
    limit: number;
    mode: 'weekly' | 'new_items' | 'manual';
    now?: Date;
}

export function catalogRowsNotYetExcludedFilter(runId: string): string {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(runId)) {
        throw new Error('Invalid audit run ID');
    }
    return `last_audit_run_id.is.null,last_audit_run_id.neq.${runId}`;
}

export class MLAuditCheckpointStore {
    // Only called under the per-owner lease. Reclaims work left in processing
    // after a worker crash; completed rows remain untouched.
    static async recoverProcessing(runId: string, ownerId: string): Promise<void> {
        const { error } = await supabase.from('ml_listings')
            .update({ last_audit_run_id: null, health_check_status: 'queued' })
            .eq('owner_id', ownerId)
            .eq('last_audit_run_id', runId)
            .eq('health_check_status', 'processing');
        if (error) throw error;
    }

    static async releaseDueFailures(runId: string, ownerId: string): Promise<void> {
        const { error } = await supabase.from('ml_listings')
            .update({ last_audit_run_id: null, health_check_status: 'queued' })
            .eq('owner_id', ownerId)
            .eq('last_audit_run_id', runId)
            .eq('health_check_status', 'failed')
            .lte('next_health_check_at', new Date().toISOString());
        if (error) throw error;
    }

    static async excludeCatalog(runId: string, ownerId: string): Promise<void> {
        const { error } = await supabase.from('ml_listings')
            .update({ last_audit_run_id: runId, health_check_status: 'skipped', health_check_error: null })
            .eq('owner_id', ownerId).eq('status', 'active').eq('catalog_listing', true)
            .or(catalogRowsNotYetExcludedFilter(runId));
        if (error) throw error;
    }

    /**
     * Must be called while holding the distributed owner lock. The short
     * select/update claim never spans an external API request.
     */
    static async claimRound(input: ClaimAuditRoundInput): Promise<AuditListingCheckpoint[]> {
        const limit = Math.min(500, Math.max(1, Math.trunc(input.limit)));
        const now = (input.now || new Date()).toISOString();
        const { data, error } = await supabase.rpc('claim_ml_audit_round', {
            p_run_id: input.runId,
            p_owner_id: input.ownerId,
            p_limit: limit,
            p_mode: input.mode,
            p_now: now,
        });

        if (error) throw error;
        return (data || []) as AuditListingCheckpoint[];
    }

    static async complete(runId: string, ownerId: string, itemIds: string[], version: string): Promise<void> {
        if (!itemIds.length) return;
        const now = new Date().toISOString();
        const { error } = await supabase
            .from('ml_listings')
            .update({
                health_last_checked_at: now,
                health_check_status: 'completed',
                health_check_version: version,
                health_check_error: null,
                health_check_attempts: 0,
                next_health_check_at: null,
            })
            .eq('owner_id', ownerId)
            .eq('last_audit_run_id', runId)
            .in('item_id', itemIds);
        if (error) throw error;
    }

    static async fail(runId: string, ownerId: string, itemId: string, message: string, attempts: number): Promise<void> {
        const safeAttempts = Math.max(1, attempts);
        const retryAt = new Date(Date.now() + Math.min(24 * 60, 5 * 2 ** (safeAttempts - 1)) * 60_000);
        const { error } = await supabase
            .from('ml_listings')
            .update({
                health_check_status: safeAttempts >= 3 ? 'skipped' : 'failed',
                health_check_error: message.slice(0, 2000),
                health_check_attempts: safeAttempts,
                next_health_check_at: safeAttempts >= 3 ? null : retryAt.toISOString(),
            })
            .eq('owner_id', ownerId)
            .eq('item_id', itemId)
            .eq('last_audit_run_id', runId);
        if (error) throw error;
    }

    static async skipIneligible(runId: string, ownerId: string, itemId: string, reason: string): Promise<void> {
        const { error } = await supabase.from('ml_listings').update({
            health_check_status: 'skipped',
            health_check_error: reason.slice(0, 2000),
            health_check_version: 'shadow-health-v1:ineligible',
            health_check_attempts: 0,
            next_health_check_at: null,
        }).eq('owner_id', ownerId).eq('item_id', itemId).eq('last_audit_run_id', runId);
        if (error) throw error;
    }

    static async counts(runId: string, ownerId: string): Promise<{ total: number; settled: number; completed: number; failed: number; ineligible: number }> {
        const base = () => supabase.from('ml_listings').select('id', { count: 'exact', head: true })
            .eq('owner_id', ownerId).eq('status', 'active').eq('catalog_listing', false);
        const [all, completed, skipped, failed] = await Promise.all([
            base(),
            base().eq('last_audit_run_id', runId).eq('health_check_status', 'completed'),
            base().eq('last_audit_run_id', runId).eq('health_check_status', 'skipped'),
            base().eq('last_audit_run_id', runId).eq('health_check_status', 'skipped').gte('health_check_attempts', 3),
        ]);
        if (all.error) throw all.error;
        if (completed.error) throw completed.error;
        if (skipped.error) throw skipped.error;
        if (failed.error) throw failed.error;
        return {
            total: all.count || 0,
            settled: (completed.count || 0) + (skipped.count || 0),
            completed: completed.count || 0,
            failed: failed.count || 0,
            ineligible: Math.max(0, (skipped.count || 0) - (failed.count || 0)),
        };
    }
}
