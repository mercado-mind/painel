import { supabase } from '../config/supabase';
import { CommerceDailyJob, commerceDailyJobId } from '../queues/commerceDailyQueue';

const TABLE = 'ml_commerce_daily_jobs';

export class CommerceDailyJobStore {
    static async ensureQueued(job: CommerceDailyJob, jobId: string, options: {
        retryFailed?: boolean;
        retryCompleted?: boolean;
    } = {}): Promise<{
        enqueue: boolean;
        scopes: CommerceDailyJob['scopes'];
        replaceExisting: boolean;
    }> {
        const { error } = await supabase.from(TABLE).upsert({
            owner_id: job.ownerId,
            ml_user_id: job.mlUserId,
            client_name: job.clientName,
            metric_date: job.metricDate,
            job_id: jobId,
            status: 'queued',
            pending_scopes: job.scopes,
            attempts: 0,
            last_error: null,
            queued_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
        }, { onConflict: 'owner_id,metric_date', ignoreDuplicates: true });
        if (error) throw error;
        const { data, error: lookupError } = await supabase.from(TABLE)
            .select('job_id,status,pending_scopes').eq('owner_id', job.ownerId).eq('metric_date', job.metricDate).single();
        if (lookupError) throw lookupError;
        if (data.job_id !== jobId) throw new Error(`Conflito de job para ${job.ownerId}/${job.metricDate}.`);
        const canRevive = (data.status === 'failed' && options.retryFailed)
            || (data.status === 'completed' && options.retryCompleted);
        if (canRevive) {
            const { data: revived, error: reviveError } = await supabase.from(TABLE).update({
                status: 'queued', pending_scopes: job.scopes, attempts: 0, last_error: null,
                queued_at: new Date().toISOString(), updated_at: new Date().toISOString(),
            }).eq('owner_id', job.ownerId).eq('metric_date', job.metricDate)
                .eq('job_id', jobId).eq('status', data.status).select('id');
            if (reviveError) throw reviveError;
            return { enqueue: Boolean(revived?.length), scopes: job.scopes, replaceExisting: Boolean(revived?.length) };
        }
        return {
            enqueue: data.status !== 'completed' && data.status !== 'failed',
            scopes: data.pending_scopes as CommerceDailyJob['scopes'],
            replaceExisting: false,
        };
    }

    static async markProcessing(job: CommerceDailyJob, attempts: number): Promise<void> {
        await this.update(job, {
            status: 'processing', attempts, pending_scopes: job.scopes,
            started_at: new Date().toISOString(), last_error: null,
        });
    }

    static async markRetry(job: CommerceDailyJob, scopes: string[], attempts: number, error: string): Promise<void> {
        await this.update(job, { status: 'retry', attempts, pending_scopes: scopes, last_error: error });
    }

    static async markFailed(job: CommerceDailyJob, scopes: string[], attempts: number, error: string): Promise<void> {
        await this.update(job, { status: 'failed', attempts, pending_scopes: scopes, last_error: error });
    }

    static async markCompleted(job: CommerceDailyJob, attempts: number): Promise<void> {
        await this.update(job, {
            status: 'completed', attempts, pending_scopes: [], last_error: null,
            completed_at: new Date().toISOString(),
        });
    }

    static async markReconciledScope(
        ownerId: string,
        metricDate: string,
        scope: 'commerce' | 'advertising',
    ): Promise<void> {
        const { data, error } = await supabase.from(TABLE)
            .select('id,status,pending_scopes')
            .eq('owner_id', ownerId).eq('metric_date', metricDate).maybeSingle();
        if (error) throw error;
        if (!data || !['failed', 'retry'].includes(String(data.status))) return;

        const pendingScopes = (data.pending_scopes || []).filter((value: string) => value !== scope);
        const completed = pendingScopes.length === 0;
        const updateValues: Record<string, unknown> = {
            status: completed ? 'completed' : 'retry',
            pending_scopes: pendingScopes,
            updated_at: new Date().toISOString(),
        };
        if (completed) {
            updateValues.last_error = null;
            updateValues.completed_at = new Date().toISOString();
        }
        const { error: updateError } = await supabase.from(TABLE).update(updateValues).eq('id', data.id);
        if (updateError) throw updateError;
    }

    private static async update(job: CommerceDailyJob, values: Record<string, unknown>): Promise<void> {
        const { data, error } = await supabase.from(TABLE).update({
            ...values, updated_at: new Date().toISOString(),
        }).eq('owner_id', job.ownerId).eq('metric_date', job.metricDate)
            .eq('job_id', commerceDailyJobId(job.ownerId, job.metricDate)).select('id');
        if (error) throw error;
        if (data?.length !== 1) throw new Error(`Status não persistido para ${job.ownerId}/${job.metricDate}.`);
    }
}
