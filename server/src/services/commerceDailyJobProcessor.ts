import { Job, UnrecoverableError } from 'bullmq';
import { CommerceDailyRunError, runCommerceDaily } from '../commerceDaily';
import { CommerceDailyJob } from '../queues/commerceDailyQueue';
import { CommerceDailyJobStore } from './commerceDailyJobStore';

export async function processCommerceDailyJob(job: Job<CommerceDailyJob>): Promise<void> {
    const attempt = job.attemptsMade + 1;
    await CommerceDailyJobStore.markProcessing(job.data, attempt);
    try {
        if (job.data.scopes.length > 0) {
            await runCommerceDaily({
                metricDate: job.data.metricDate,
                client: job.data.mlUserId,
                ownerId: job.data.ownerId,
                scopes: job.data.scopes,
                commerceReconciliationDays: job.data.commerceReconciliationDays,
                adsReconciliationDays: job.data.adsReconciliationDays,
                throwOnFailure: true,
                devPilot: process.env.COMMERCE_DEV_PILOT_ENABLED === 'true',
            });
            await job.updateData({ ...job.data, scopes: [] });
        }
    } catch (error) {
        const exhausted = attempt >= Number(job.opts.attempts || 1);
        if (!(error instanceof CommerceDailyRunError)) {
            const message = error instanceof Error ? error.message : String(error);
            if (exhausted) await CommerceDailyJobStore.markFailed(job.data, job.data.scopes, attempt, message);
            else await CommerceDailyJobStore.markRetry(job.data, job.data.scopes, attempt, message);
            throw error;
        }
        const failedScopes = [...new Set(error.failures.map(item => item.scope))];
        await job.updateData({ ...job.data, scopes: failedScopes });
        const permanent = error.failures.every(item => /invalid_grant|authorization code|refresh token may be expired/i.test(item.error));
        if (permanent || exhausted) {
            await CommerceDailyJobStore.markFailed(job.data, failedScopes, attempt, error.message);
            throw new UnrecoverableError(error.message);
        }
        await CommerceDailyJobStore.markRetry(job.data, failedScopes, attempt, error.message);
        throw error;
    }
    await CommerceDailyJobStore.markCompleted(job.data, attempt);
}
