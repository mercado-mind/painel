import { ListingSyncJobStatus } from '../ml/jobs/listingSyncJob';

export type ActiveListingSyncJob = Readonly<{
    id: string;
    status: ListingSyncJobStatus;
    created_at: string;
    updated_at: string;
}>;

export const QUEUED_STALE_MS = 60 * 60_000;
export const PROCESSING_STALE_MS = 4 * 60 * 60_000;

export function isListingSyncJobStale(job: ActiveListingSyncJob, nowMs = Date.now()): boolean {
    const reference = Date.parse(job.updated_at || job.created_at);
    if (!Number.isFinite(reference)) return true;
    const age = Math.max(0, nowMs - reference);
    return job.status === 'queued'
        ? age >= QUEUED_STALE_MS
        : job.status === 'processing' && age >= PROCESSING_STALE_MS;
}
