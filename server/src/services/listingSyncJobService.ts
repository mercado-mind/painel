import { supabase } from '../config/supabase';
import { ListingSyncJobData } from '../ml/jobs/listingSyncJob';
import { executeOperation } from '../ml/orchestrator/operationExecutor';
import { getListingSyncQueue } from '../queues/listingSyncQueue';
import { runWithObservabilityContext } from '../utils/observability';
import { MLListingService } from './mlListingService';

export class ListingSyncJobService {
    static async enqueue(requestedByUserId: string, ownerId: string) {
        const now = new Date().toISOString();
        const { data: created, error } = await supabase
            .from('ml_listing_sync_jobs')
            .insert({
                requested_by_user_id: requestedByUserId,
                owner_id: ownerId,
                status: 'queued',
            })
            .select('*')
            .single();

        if (error?.code === '23505') {
            const { data: existing, error: existingError } = await supabase
                .from('ml_listing_sync_jobs')
                .select('*')
                .eq('owner_id', ownerId)
                .in('status', ['queued', 'processing'])
                .order('created_at', { ascending: false })
                .limit(1)
                .single();
            if (existingError) throw existingError;
            return { job: existing, source: 'existing' as const };
        }
        if (error) throw error;

        await supabase.from('ml_tokens').update({
            sync_status: 'syncing',
            sync_progress: 1,
            updated_at: now,
        }).eq('owner_id', ownerId);

        try {
            await getListingSyncQueue().add('LISTINGS_SYNC', {
                syncJobId: created.id,
                requestedByUserId,
                ownerId,
            } satisfies ListingSyncJobData, { jobId: created.id });
        } catch (queueError: any) {
            await this.markFailed(created.id, ownerId, queueError?.message || 'Falha ao enfileirar sincronizacao.');
            throw queueError;
        }

        return { job: created, source: 'created' as const };
    }

    static async process(data: ListingSyncJobData): Promise<void> {
        const { data: current, error: readError } = await supabase
            .from('ml_listing_sync_jobs')
            .select('status,attempts')
            .eq('id', data.syncJobId)
            .single();
        if (readError) throw readError;
        if (current.status === 'completed') return;

        const startedAt = new Date().toISOString();
        const { error: startError } = await supabase
            .from('ml_listing_sync_jobs')
            .update({
                status: 'processing',
                attempts: Number(current.attempts || 0) + 1,
                started_at: startedAt,
                updated_at: startedAt,
                error_message: null,
            })
            .eq('id', data.syncJobId);
        if (startError) throw startError;

        const currentItems = await MLListingService.getListingsFromDb(data.ownerId);
        const result = await runWithObservabilityContext({
            request_id: `listing-sync:${data.syncJobId}`,
            user_id: data.requestedByUserId,
            owner_id: data.ownerId,
            route: 'worker:listing-sync',
            method: 'JOB',
        }, () => executeOperation({
            type: 'LISTINGS_SYNC',
            operationId: data.syncJobId,
            actualExecutor: 'WORKER',
            input: { expectedItems: currentItems.length },
            work: () => MLListingService.syncListings(data.requestedByUserId, data.ownerId),
        }));

        if (result.alreadyRunning) {
            throw new Error(`LISTINGS_SYNC lock ainda ocupado para ${data.ownerId}`);
        }

        const completedAt = new Date().toISOString();
        const { error: completeError } = await supabase
            .from('ml_listing_sync_jobs')
            .update({
                status: 'completed',
                result,
                completed_at: completedAt,
                updated_at: completedAt,
                error_message: null,
            })
            .eq('id', data.syncJobId);
        if (completeError) throw completeError;
    }

    static async markFailed(jobId: string, ownerId: string, message: string): Promise<void> {
        const completedAt = new Date().toISOString();
        const { error } = await supabase
            .from('ml_listing_sync_jobs')
            .update({
                status: 'failed',
                error_message: message.slice(0, 2_000),
                completed_at: completedAt,
                updated_at: completedAt,
            })
            .eq('id', jobId);
        if (error) throw error;

        await supabase.from('ml_tokens').update({
            sync_status: 'error',
            sync_progress: 0,
            updated_at: completedAt,
        }).eq('owner_id', ownerId);
    }
}
