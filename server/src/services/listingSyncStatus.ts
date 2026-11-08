import { ListingSyncJobStatus } from '../ml/jobs/listingSyncJob';

export type ActiveListingSyncJob = Readonly<{
    id: string;
    status: ListingSyncJobStatus;
    created_at: string;
    updated_at: string;
}>;

export const QUEUED_STALE_MS = 60 * 60_000;
export const PROCESSING_STALE_MS = 4 * 60 * 60_000;
export const TERMINAL_STATUS_VISIBLE_MS = 10 * 60_000;

export function isListingSyncJobStale(job: ActiveListingSyncJob, nowMs = Date.now()): boolean {
    const reference = Date.parse(job.updated_at || job.created_at);
    if (!Number.isFinite(reference)) return true;
    const age = Math.max(0, nowMs - reference);
    return job.status === 'queued'
        ? age >= QUEUED_STALE_MS
        : job.status === 'processing' && age >= PROCESSING_STALE_MS;
}

export function isRecentListingSyncTerminalStatus(
    job: Pick<ActiveListingSyncJob, 'updated_at'>,
    nowMs = Date.now(),
): boolean {
    const updatedAt = Date.parse(job.updated_at);
    return Number.isFinite(updatedAt)
        && Math.max(0, nowMs - updatedAt) < TERMINAL_STATUS_VISIBLE_MS;
}

export type ListingSyncView = { status: string; progress: number; stalled?: boolean; job_id?: string; message?: string };

/**
 * Situação da sincronização como o painel mostra (GET /api/ml/sync-status), a partir da conta e do último job.
 * Usada também no link de onboarding do cliente, para os dois mostrarem a mesma coisa.
 */
export function listingSyncView(
    token: { sync_status?: string | null; sync_progress?: number | null } | null,
    latestJob: (ActiveListingSyncJob & { error_message?: string | null }) | null,
    nowMs = Date.now(),
): ListingSyncView {
    const activeJob = latestJob && ['queued', 'processing'].includes(latestJob.status) ? latestJob : null;
    if (activeJob && isListingSyncJobStale(activeJob, nowMs)) {
        return { status: 'error', progress: 0, stalled: true, job_id: activeJob.id, message: 'A sincronização não iniciou no tempo esperado. Tente novamente.' };
    }
    if (activeJob) return { status: 'syncing', progress: Math.max(1, Number(token?.sync_progress || 0)), stalled: false, job_id: activeJob.id };
    if (latestJob?.status === 'completed' && isRecentListingSyncTerminalStatus(latestJob, nowMs)) {
        return { status: 'completed', progress: 100, stalled: false, job_id: latestJob.id };
    }
    if (latestJob?.status === 'failed' && isRecentListingSyncTerminalStatus(latestJob, nowMs)) {
        return { status: 'error', progress: 0, stalled: false, job_id: latestJob.id, message: latestJob.error_message || 'A sincronização não pôde ser concluída.' };
    }
    if (token?.sync_status === 'syncing') {
        return { status: 'error', progress: 0, stalled: true, message: 'O estado da sincronização ficou inconsistente. Inicie uma nova sincronização.' };
    }
    return { status: token?.sync_status || 'idle', progress: token?.sync_progress || 0 };
}
