import { MLAuditRoundJob, auditRoundJobId, getMLAuditQueue } from '../queues/mlAuditQueue';
import { LockService } from '../utils/lock';
import { isDevelopmentAuditOutboxWriteEnabled, isScalableAuditEnabled } from './mlAuditFeature';
import { MLAuditCheckpointStore } from './mlAuditCheckpointStore';
import { MLAuditRunStore } from './mlAuditRunStore';
import { MLHealthRefreshService } from './mlHealthRefreshService';
import { PerformanceThresholds } from './mlPerformanceDiagnosis';
import { MLAuditAccountDiagnosticsService } from './mlAuditAccountDiagnosticsService';
import { buildAuditOutboxPreview, PerformanceIssuePreview, summarizePreview } from './mlAuditOutboxPreview';
import { ClickUpCommandOutboxService } from './clickupCommandOutboxService';

const MAX_ITEMS_PER_ROUND = 200;
const MAX_ROUND_MS = 10 * 60_000;
const LEASE_SECONDS = 15 * 60;

export type EnqueueAuditRound = (job: MLAuditRoundJob, delayMs: number) => Promise<void>;

const enqueueAuditRound: EnqueueAuditRound = async (job, delayMs) => {
    await getMLAuditQueue().add('audit-round', job, {
        jobId: auditRoundJobId(job),
        delay: delayMs,
    });
};

export function rateLimitDelayMsForError(error: any): number {
    if (error?.response?.status !== 429) return 0;
    const retryAfter = Number(error.response.headers?.['retry-after']);
    return Number.isFinite(retryAfter) && retryAfter > 0
        ? Math.min(15 * 60_000, retryAfter * 1000)
        : 60_000;
}

export function isInactivePerformanceError(error: any): boolean {
    return error?.response?.status === 400
        && error?.response?.data?.message === 'Entity not calculated: Only status active is supported';
}

export function isPermanentPerformanceError(error: any): boolean {
    const status = Number(error?.response?.status);
    return isInactivePerformanceError(error) || status === 400 || status === 404;
}

export class MLAuditRoundService {
    /** Pilot only: validates bounded, resumable Health collection without ClickUp writes. */
    static async process(job: MLAuditRoundJob, enqueueNext: EnqueueAuditRound = enqueueAuditRound): Promise<void> {
        if (!isScalableAuditEnabled()) throw new Error('Scalable audit feature flag is disabled');
        const run = await MLAuditRunStore.get(job.runId);
        if (run.status !== 'running') return;
        if (run.run_type !== 'manual' || run.metadata?.pilotOwnerId !== job.ownerId) {
            throw new Error('Audit pilot owner/run mismatch');
        }
        const shadowPerformance = run.metadata?.mode === 'shadow-performance';
        let runMetadata = { ...run.metadata };
        const thresholds = run.metadata?.thresholds as PerformanceThresholds | undefined;
        if (shadowPerformance && (!thresholds || !Number.isFinite(thresholds.health)
            || !Number.isFinite(thresholds.experience))) {
            throw new Error('Shadow performance thresholds missing from run');
        }

        const lease = await LockService.acquireLease(`ml-audit:${job.ownerId}`, LEASE_SECONDS);
        if (!lease) throw new Error(`Audit owner ${job.ownerId} is busy`);
        let leaseLost = false;
        const renewal = setInterval(() => {
            void LockService.renewLease(lease, LEASE_SECONDS)
                .then((renewed) => { if (!renewed) leaseLost = true; })
                .catch(() => { leaseLost = true; });
        }, 30_000);
        renewal.unref();

        try {
            if (shadowPerformance && !runMetadata.accountDiagnostics) {
                let diagnostics;
                try {
                    diagnostics = await MLAuditAccountDiagnosticsService.collect(job.ownerId);
                } catch (error: any) {
                    const delay = rateLimitDelayMsForError(error);
                    if (!delay) throw error;
                    await enqueueNext({ ...job, round: job.round + 1 }, delay);
                    console.warn(`[AUDIT] run=${job.runId} recebeu 429 nos diagnósticos; retomada em ${delay}ms.`);
                    return;
                }
                runMetadata = { ...runMetadata, accountDiagnostics: diagnostics };
                await MLAuditRunStore.updateMetadata(job.runId, runMetadata);
                console.log(`[AUDIT] run=${job.runId} account diagnostics: `
                    + `catalog=${diagnostics.catalogEligibility.length} moderations=${diagnostics.moderations.length} `
                    + `competition=${diagnostics.competition.length} full=${diagnostics.fullLowHealth.length}; `
                    + `ClickUp disabled`);
            }
            await MLAuditCheckpointStore.recoverProcessing(job.runId, job.ownerId);
            await MLAuditCheckpointStore.releaseDueFailures(job.runId, job.ownerId);
            await MLAuditCheckpointStore.excludeCatalog(job.runId, job.ownerId);
            const deadline = Date.now() + MAX_ROUND_MS;
            let processed = 0;
            let rateLimitDelayMs = 0;
            let qualityIssues = 0;
            let experienceIssues = 0;
            let partialHealth = 0;
            const roundPerformance: PerformanceIssuePreview = { quality: [], experience: [] };
            while (processed < MAX_ITEMS_PER_ROUND && Date.now() < deadline) {
                if (leaseLost) throw new Error('Audit owner lease was lost');
                const [item] = await MLAuditCheckpointStore.claimRound({
                    runId: job.runId, ownerId: job.ownerId, limit: 1, mode: 'manual',
                });
                if (!item) break;

                try {
                    const result = await MLHealthRefreshService.refreshBatch(job.ownerId, [item.item_id],
                        shadowPerformance ? { runId: job.runId, thresholds: thresholds!,
                            includePurchaseExperience: false } : undefined);
                    if (leaseLost) throw new Error('Audit owner lease was lost');
                    const diagnosis = result.diagnostics?.find((entry) => entry.itemId === item.item_id);
                    if (result.eligible !== 1 || result.unsupported > 0
                        || (shadowPerformance ? !diagnosis : result.refreshed !== 1 && result.skippedFresh !== 1)) {
                        throw new Error('Health resource unavailable or listing ineligible');
                    }
                    await MLAuditCheckpointStore.complete(job.runId, job.ownerId, [item.item_id],
                        shadowPerformance ? 'shadow-performance-v1' : 'shadow-health-v1');
                    qualityIssues += Number(Boolean(diagnosis?.qualityIssue));
                    experienceIssues += Number(Boolean(diagnosis?.purchaseExperienceIssue));
                    if (diagnosis?.qualityIssue) roundPerformance.quality.push({
                        itemId: item.item_id,
                        keys: diagnosis.qualityIssue.pendingVariables.map((variable) => variable.key),
                    });
                    if (diagnosis?.purchaseExperienceIssue) roundPerformance.experience.push(item.item_id);
                    partialHealth += Number(Boolean(shadowPerformance && result.refreshed === 0));
                } catch (error: any) {
                    if (leaseLost) throw error;
                    if (isPermanentPerformanceError(error)) {
                        await MLAuditCheckpointStore.skipIneligible(job.runId, job.ownerId, item.item_id,
                            error?.response?.data?.message || error?.message || `HTTP ${error?.response?.status}`);
                    } else {
                        await MLAuditCheckpointStore.fail(job.runId, job.ownerId, item.item_id,
                            error?.message || String(error), item.health_check_attempts + 1);
                    }
                    rateLimitDelayMs = rateLimitDelayMs || rateLimitDelayMsForError(error);
                }
                processed++;
                if (rateLimitDelayMs) break;
                if (processed % 10 === 0) await MLAuditRunStore.heartbeat(job.runId);
            }

            if (leaseLost) throw new Error('Audit owner lease was lost');
            if (shadowPerformance) console.log(`[AUDIT] run=${job.runId} round=${job.round} `
                + `processed=${processed} quality=${qualityIssues} experience=${experienceIssues} `
                + `partialHealth=${partialHealth}; ClickUp disabled`);
            if (shadowPerformance) {
                const previous = (runMetadata.performanceDiagnostics
                    || { quality: [], experience: [] }) as PerformanceIssuePreview;
                runMetadata = { ...runMetadata, performanceDiagnostics: {
                    quality: [...previous.quality, ...roundPerformance.quality],
                    experience: [...new Set([...previous.experience, ...roundPerformance.experience])],
                } };
                await MLAuditRunStore.updateMetadata(job.runId, runMetadata);
            }
            const counts = await MLAuditCheckpointStore.counts(job.runId, job.ownerId);
            await MLAuditRunStore.setTotals(job.runId, 1, counts.total);
            await MLAuditRunStore.heartbeat(job.runId);
            if (counts.settled >= counts.total) {
                if (shadowPerformance) {
                    const preview = buildAuditOutboxPreview({
                        ownerId: job.ownerId,
                        issueVersion: `shadow-v1:${run.run_date}`,
                        account: runMetadata.accountDiagnostics as any,
                        performance: runMetadata.performanceDiagnostics as PerformanceIssuePreview,
                    });
                    const outboxWriteEnabled = isDevelopmentAuditOutboxWriteEnabled();
                    if (outboxWriteEnabled) {
                        await ClickUpCommandOutboxService.enqueueMany(preview.map((command) => ({
                                ownerId: job.ownerId,
                                itemId: command.itemId,
                                commandType: command.commandType,
                                issueType: command.issueType,
                                issueVersion: `shadow-v1:${run.run_date}`,
                                payload: { previewOnly: true, runId: job.runId,
                                    issueType: command.issueType, clickupDeliveryEnabled: false },
                            })));
                    }
                    runMetadata = { ...runMetadata,
                        legacyComparison: { status: 'projected-from-legacy-rules',
                            comparisonMode: 'rule-equivalence-without-legacy-side-effects',
                            ruleVersion: 'legacy-2026-09-16',
                            diagnostics: preview.length },
                        outboxPreview: { enabled: outboxWriteEnabled, deliveryEnabled: false,
                            written: outboxWriteEnabled ? preview.length : 0, total: preview.length,
                            byIssueType: summarizePreview(preview), commands: preview },
                    };
                }
                await MLAuditRunStore.finish(job.runId, counts.failed ? 'failed' : 'completed', {
                    processed: counts.completed,
                    failed: counts.failed,
                    metadata: { ...runMetadata, rounds: job.round,
                        ineligible: counts.ineligible },
                });
                return;
            }

            const next = { ...job, round: job.round + 1 };
            await enqueueNext(next, rateLimitDelayMs || (processed === 0 ? 5 * 60_000 : 0));
        } finally {
            clearInterval(renewal);
            await LockService.releaseLease(lease);
        }
    }
}
