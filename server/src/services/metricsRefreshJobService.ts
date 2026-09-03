import { createHash } from 'node:crypto';
import { supabase } from '../config/supabase';
import { executeOperation } from '../ml/orchestrator/operationExecutor';
import { MetricsRefreshJobData } from '../ml/jobs/metricsRefreshJob';
import { getMetricsRefreshQueue } from '../queues/metricsQueue';
import { MLMetricsService } from './mlMetricsService';
import { MLTokenService } from './mlTokenService';
import { runWithObservabilityContext } from '../utils/observability';

export class MetricsRefreshJobService {
    static requestKey(ownerId: string, dateFrom: string, dateTo: string): string {
        return createHash('sha256').update(`${ownerId}:${dateFrom}:${dateTo}`).digest('hex');
    }

    static async enqueue(data: Omit<MetricsRefreshJobData, 'refreshJobId'>) {
        const requestKey = this.requestKey(data.ownerId, data.dateFrom, data.dateTo);
        const { data: created, error } = await supabase
            .from('ml_metrics_refresh_jobs')
            .insert({
                request_key: requestKey,
                requested_by_user_id: data.requestedByUserId,
                owner_id: data.ownerId,
                date_from: data.dateFrom,
                date_to: data.dateTo,
                status: 'queued',
            })
            .select('*')
            .single();

        if (error?.code === '23505') {
            const { data: existing, error: existingError } = await supabase
                .from('ml_metrics_refresh_jobs')
                .select('*')
                .eq('request_key', requestKey)
                .in('status', ['queued', 'processing'])
                .order('created_at', { ascending: false })
                .limit(1)
                .single();
            if (existingError) throw existingError;
            // The database is the durable source of truth, while Redis may be
            // restarted or replaced independently. Re-adding with the same
            // BullMQ job id is idempotent when the job still exists and repairs
            // an orphaned queued row when it no longer exists in Redis.
            await this.enqueueInRedis(existing.id, data);
            return { job: existing, source: 'existing' as const };
        }
        if (error) throw error;

        try {
            await this.enqueueInRedis(created.id, data);
        } catch (queueError: any) {
            await this.markFailed(created.id, queueError?.message || 'Falha ao enfileirar Metrics.');
            throw queueError;
        }

        return { job: created, source: 'created' as const };
    }

    private static async enqueueInRedis(
        refreshJobId: string,
        data: Omit<MetricsRefreshJobData, 'refreshJobId'>,
    ) {
        return getMetricsRefreshQueue().add('METRICS_REFRESH', {
            ...data,
            refreshJobId,
        } satisfies MetricsRefreshJobData, { jobId: refreshJobId });
    }

    static async get(jobId: string) {
        const { data, error } = await supabase
            .from('ml_metrics_refresh_jobs')
            .select('id, owner_id, date_from, date_to, status, result, error_message, attempts, created_at, started_at, completed_at, updated_at')
            .eq('id', jobId)
            .single();
        if (error) throw error;
        return data;
    }

    static async process(data: MetricsRefreshJobData) {
        const { data: current, error: readError } = await supabase
            .from('ml_metrics_refresh_jobs')
            .select('attempts,status')
            .eq('id', data.refreshJobId)
            .single();
        if (readError) throw readError;
        if (current.status === 'completed') return;

        const { error: startError } = await supabase
            .from('ml_metrics_refresh_jobs')
            .update({
                status: 'processing',
                attempts: Number(current.attempts || 0) + 1,
                started_at: new Date().toISOString(),
                updated_at: new Date().toISOString(),
                error_message: null,
            })
            .eq('id', data.refreshJobId);
        if (startError) throw startError;

        const result = await runWithObservabilityContext({
            request_id: `metrics-job:${data.refreshJobId}`,
            user_id: data.requestedByUserId,
            owner_id: data.ownerId,
            route: 'worker:metrics-refresh',
            method: 'JOB',
        }, async () => {
            const { accessToken, mlUserId } = await MLTokenService.getValidAccessToken(
                data.requestedByUserId,
                data.ownerId,
            );
            return executeOperation({
                type: 'METRICS_REFRESH',
                operationId: data.refreshJobId,
                actualExecutor: 'WORKER',
                input: { dateFrom: data.dateFrom, dateTo: data.dateTo },
                work: () => MLMetricsService.getMetrics(
                    accessToken,
                    mlUserId,
                    data.dateFrom,
                    data.dateTo,
                ),
            });
        });

        const completedAt = new Date().toISOString();
        const { error: completeError } = await supabase
            .from('ml_metrics_refresh_jobs')
            .update({
                status: 'completed',
                result,
                completed_at: completedAt,
                updated_at: completedAt,
            })
            .eq('id', data.refreshJobId);
        if (completeError) throw completeError;
    }

    static async markFailed(jobId: string, message: string) {
        const completedAt = new Date().toISOString();
        const { error } = await supabase
            .from('ml_metrics_refresh_jobs')
            .update({
                status: 'failed',
                error_message: message.slice(0, 2_000),
                completed_at: completedAt,
                updated_at: completedAt,
            })
            .eq('id', jobId);
        if (error) throw error;
    }
}
