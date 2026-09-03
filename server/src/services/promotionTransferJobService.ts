import { supabase } from '../config/supabase';
import { executeOperation } from '../ml/orchestrator/operationExecutor';
import { PromotionTransferJobData } from '../ml/jobs/promotionTransferJob';
import { getPromotionTransferQueue } from '../queues/promotionTransferQueue';
import { runWithObservabilityContext } from '../utils/observability';
import { MLPromotionService } from './mlPromotionService';

type TransferRequest = {
    ownerId: string;
    sourceId: string;
    sourceName?: string;
    sourceType: string;
    targetId: string;
    targetName?: string;
    targetType: string;
};

export class PromotionTransferJobService {
    private static async resolveActiveConflict(ownerId: string, requestKey: string) {
        const { data: existing, error } = await supabase.from('ml_promotion_transfer_jobs')
            .select('*').eq('owner_id', ownerId).in('status', ['queued', 'processing'])
            .order('created_at', { ascending: false }).limit(1).single();
        if (error) throw error;
        if (existing.request_key !== requestKey) {
            throw new Error('Esta conta já possui outra análise ou transferência de promoções em andamento.');
        }
        return existing;
    }

    private static async enqueue(created: any) {
        try {
            await getPromotionTransferQueue().add('PROMOTION_TRANSFER', {
                transferJobId: created.id,
            } satisfies PromotionTransferJobData, { jobId: created.id });
        } catch (error: any) {
            await this.markFailed(created.id, error?.message || 'Falha ao enfileirar transferência.');
            throw error;
        }
    }

    static async enqueueAnalysis(requestedByUserId: string, request: TransferRequest) {
        const requestKey = ['analysis', request.ownerId, request.sourceId, request.sourceType, request.targetId, request.targetType].join(':');
        const { data: created, error } = await supabase.from('ml_promotion_transfer_jobs').insert({
            requested_by_user_id: requestedByUserId,
            owner_id: request.ownerId,
            phase: 'analysis',
            status: 'queued',
            request_key: requestKey,
            source_id: request.sourceId,
            source_name: request.sourceName || null,
            source_type: request.sourceType,
            target_id: request.targetId,
            target_name: request.targetName || null,
            target_type: request.targetType,
        }).select('*').single();

        if (error?.code === '23505') {
            const existing = await this.resolveActiveConflict(request.ownerId, requestKey);
            return { job: existing, source: 'existing' as const };
        }
        if (error) throw error;
        await this.enqueue(created);
        return { job: created, source: 'created' as const };
    }

    static async enqueueTransfer(requestedByUserId: string, analysisJobId: string, prices: Record<string, unknown>) {
        const analysis = await this.getJob(analysisJobId, requestedByUserId);
        if (analysis.phase !== 'analysis' || analysis.status !== 'completed') throw new Error('A análise de elegibilidade ainda não foi concluída.');
        const eligibleIds = new Set((analysis.result?.eligible || []).map((item: any) => String(item.id)));
        const requestedPrices = Object.fromEntries(Object.entries(prices || {}).filter(([itemId]) => eligibleIds.has(String(itemId))));
        if (!Object.keys(requestedPrices).length) throw new Error('Nenhum anúncio elegível foi selecionado para inclusão.');

        const requestKey = `transfer:${analysisJobId}`;
        const { data: created, error } = await supabase.from('ml_promotion_transfer_jobs').insert({
            requested_by_user_id: requestedByUserId,
            owner_id: analysis.owner_id,
            phase: 'transfer',
            status: 'queued',
            request_key: requestKey,
            source_id: analysis.source_id,
            source_name: analysis.source_name,
            source_type: analysis.source_type,
            target_id: analysis.target_id,
            target_name: analysis.target_name,
            target_type: analysis.target_type,
            analysis_job_id: analysisJobId,
            requested_prices: requestedPrices,
            total_items: Object.keys(requestedPrices).length,
        }).select('*').single();

        if (error?.code === '23505') {
            const existing = await this.resolveActiveConflict(analysis.owner_id, requestKey);
            return { job: existing, source: 'existing' as const };
        }
        if (error) throw error;
        await this.enqueue(created);
        return { job: created, source: 'created' as const };
    }

    static async getJob(jobId: string, requestedByUserId: string) {
        const { data, error } = await supabase.from('ml_promotion_transfer_jobs').select('*')
            .eq('id', jobId).eq('requested_by_user_id', requestedByUserId).single();
        if (error) throw error;
        return data;
    }

    static async listHistory(ownerId: string, page = 1, pageSize = 20) {
        const safePage = Math.max(1, Math.floor(page));
        const safePageSize = Math.min(100, Math.max(1, Math.floor(pageSize)));
        const from = (safePage - 1) * safePageSize;
        const to = from + safePageSize - 1;
        const { data, error, count } = await supabase.from('ml_promotion_transfer_jobs')
            .select('id,requested_by_user_id,status,source_id,source_name,source_type,target_id,target_name,target_type,progress,total_items,processed_items,result,error_message,requested_prices,created_at,started_at,completed_at', { count: 'exact' })
            .eq('owner_id', ownerId)
            .eq('phase', 'transfer')
            .order('created_at', { ascending: false })
            .range(from, to);
        if (error) throw error;
        return { results: data || [], paging: { page: safePage, page_size: safePageSize, total: count || 0 } };
    }

    static async process(data: PromotionTransferJobData) {
        const { data: job, error } = await supabase.from('ml_promotion_transfer_jobs').select('*').eq('id', data.transferJobId).single();
        if (error) throw error;
        if (job.status === 'completed') return;

        const now = new Date().toISOString();
        const { error: startError } = await supabase.from('ml_promotion_transfer_jobs').update({
            status: 'processing', started_at: job.started_at || now, updated_at: now,
            attempts: Number(job.attempts || 0) + 1, error_message: null,
        }).eq('id', job.id);
        if (startError) throw startError;

        const updateProgress = async (processed: number, total: number) => {
            const progress = total ? Math.min(99, Math.round((processed / total) * 100)) : 0;
            await supabase.from('ml_promotion_transfer_jobs').update({
                processed_items: processed, total_items: total, progress, updated_at: new Date().toISOString(),
            }).eq('id', job.id);
        };

        const result = await runWithObservabilityContext({
            request_id: `promotion-transfer:${job.id}`,
            user_id: job.requested_by_user_id,
            owner_id: job.owner_id,
            route: 'worker:promotion-transfer',
            method: 'JOB',
        }, () => executeOperation<any>({
            type: 'PROMOTION_TRANSFER', operationId: job.id, actualExecutor: 'WORKER',
            input: { expectedItems: Number(job.total_items || 0), phase: job.phase },
            work: () => job.phase === 'analysis'
                ? MLPromotionService.analyzePromotionTransfer(job.requested_by_user_id, job.owner_id, job.source_id, job.source_type, job.target_id, job.target_type, updateProgress)
                : MLPromotionService.transferPromotionItems(job.requested_by_user_id, job.owner_id, job.source_id, job.source_type, job.target_id, job.target_type, job.requested_prices || {}, updateProgress),
        }));

        const completedAt = new Date().toISOString();
        const { error: completeError } = await supabase.from('ml_promotion_transfer_jobs').update({
            status: 'completed', progress: 100, result, completed_at: completedAt, updated_at: completedAt,
        }).eq('id', job.id);
        if (completeError) throw completeError;
    }

    static async markFailed(jobId: string, message: string) {
        const completedAt = new Date().toISOString();
        const { error } = await supabase.from('ml_promotion_transfer_jobs').update({
            status: 'failed', error_message: message.slice(0, 2_000), completed_at: completedAt, updated_at: completedAt,
        }).eq('id', jobId);
        if (error) throw error;
    }
}
