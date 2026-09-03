import { supabase } from '../config/supabase';
import { executeOperation } from '../ml/orchestrator/operationExecutor';
import { MLAdsMetrics, MLCampaign, MLMetricsData, MLMetricsService, MLMetricsWarning } from './mlMetricsService';
import { MLTokenService } from './mlTokenService';
import { getMetricsBackfillQueue, getMetricsDailyQueue } from '../queues/metricsDailyQueue';
import { runWithObservabilityContext } from '../utils/observability';
import { MetricsDailyJob, metricsDailyOperationId } from '../ml/jobs/metricsDailyJob';
import { previousLocalDate } from './metricsDailyRunService';

export type { MetricsDailyJob } from '../ml/jobs/metricsDailyJob';

export class MetricsDailySnapshotService {
    static async waitForDailyPriority(): Promise<void> {
        const pollIntervalMs = 30_000;
        const healthyHeartbeatMs = 15 * 60 * 1000;

        for (;;) {
            const healthySince = new Date(Date.now() - healthyHeartbeatMs).toISOString();
            const { data, error } = await supabase.from('ml_metrics_daily_runs')
                .select('run_date')
                .eq('status', 'running')
                .gte('heartbeat_at', healthySince)
                .limit(1);
            if (error) throw error;
            if (!data?.length) return;

            console.log(`[METRICS-BACKFILL] Aguardando a coleta diária ${data[0].run_date} liberar o orçamento ML.`);
            await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
        }
    }

    private static inclusiveDates(dateFrom: string, dateTo: string): string[] {
        const start = new Date(`${dateFrom}T00:00:00Z`);
        const end = new Date(`${dateTo}T00:00:00Z`);
        const dates: string[] = [];
        for (const current = new Date(start); current <= end; current.setUTCDate(current.getUTCDate() + 1)) {
            dates.push(current.toISOString().slice(0, 10));
        }
        return dates;
    }

    static async enqueueOwnerDate(
        ownerId: string,
        metricDate: string,
        priority = 10,
        queueType: 'daily' | 'backfill' = 'backfill',
    ): Promise<boolean> {
        const { data: existing, error: existingError } = await supabase.from('ml_metrics_daily_snapshots')
            .select('status').eq('owner_id', ownerId).eq('metric_date', metricDate).maybeSingle();
        if (existingError) throw existingError;
        if (existing?.status === 'completed') return false;

        const { error: upsertError } = await supabase.from('ml_metrics_daily_snapshots').upsert({
            owner_id: ownerId, metric_date: metricDate, status: 'queued', result: null,
            partial: false, warnings: [], error_message: null, updated_at: new Date().toISOString(),
        }, { onConflict: 'owner_id,metric_date', ignoreDuplicates: true });
        if (upsertError) throw upsertError;

        const queue = queueType === 'daily' ? getMetricsDailyQueue() : getMetricsBackfillQueue();
        const jobId = `metrics-daily-${ownerId}-${metricDate}`;
        const previousJob = await queue.getJob(jobId);
        if (previousJob && (await previousJob.getState()) === 'failed') await previousJob.remove();
        await queue.add('METRICS_DAILY_SNAPSHOT', { ownerId, metricDate } satisfies MetricsDailyJob, {
            jobId,
            priority,
        });
        return true;
    }

    private static sumMetrics(items: MLAdsMetrics[]): MLAdsMetrics {
        const sum = (key: keyof MLAdsMetrics) => items.reduce((total, item) => total + Number(item?.[key] || 0), 0);
        const clicks = sum('clicks');
        const prints = sum('prints');
        const cost = sum('cost');
        const totalAmount = sum('total_amount');
        const organicAmount = sum('organic_units_amount');
        const units = sum('units_quantity');
        return {
            clicks, prints, cost, total_amount: totalAmount, units_quantity: units,
            direct_amount: sum('direct_amount'), indirect_amount: sum('indirect_amount'),
            cpc: clicks > 0 ? cost / clicks : 0,
            ctr: prints > 0 ? (clicks / prints) * 100 : 0,
            roas: cost > 0 ? totalAmount / cost : 0,
            cvr: clicks > 0 ? (units / clicks) * 100 : 0,
            organic_units_amount: organicAmount,
            tacos: totalAmount + organicAmount > 0 ? (cost / (totalAmount + organicAmount)) * 100 : 0,
        };
    }

    static async readRange(ownerId: string, dateFrom: string, dateTo: string): Promise<MLMetricsData> {
        const datePattern = /^\d{4}-\d{2}-\d{2}$/;
        const start = new Date(`${dateFrom}T00:00:00Z`);
        const end = new Date(`${dateTo}T00:00:00Z`);
        const periodDays = Math.floor((end.getTime() - start.getTime()) / 86_400_000) + 1;
        if (!datePattern.test(dateFrom) || !datePattern.test(dateTo) ||
            !Number.isFinite(periodDays) || periodDays < 1 || periodDays > 90) {
            throw Object.assign(new Error('O período deve estar em ordem cronológica e ter no máximo 90 dias.'), {
                status: 400, code: 'METRICS_INVALID_DATE_RANGE',
            });
        }
        const lastConsolidatedDate = previousLocalDate();
        if (dateTo > lastConsolidatedDate) {
            throw Object.assign(new Error(`As métricas estão disponíveis somente até ${lastConsolidatedDate}.`), {
                status: 400, code: 'METRICS_DATE_NOT_CONSOLIDATED', lastConsolidatedDate,
            });
        }
        const { data, error } = await supabase.from('ml_metrics_daily_snapshots').select('metric_date,status,result,warnings')
            .eq('owner_id', ownerId)
            .gte('metric_date', dateFrom).lte('metric_date', dateTo).order('metric_date');
        if (error) throw error;
        const completedRows = (data || []).filter(row => row.status === 'completed' && row.result);
        const completedDates = new Set(completedRows
            .map(row => String(row.metric_date)));
        const missingDates = this.inclusiveDates(dateFrom, dateTo).filter(date => !completedDates.has(date));
        if (missingDates.length) {
            // Reuse a completed aggregate refresh when one already covers the
            // exact range. Legacy Orders warnings do not invalidate Product Ads.
            const { data: cachedRanges, error: cachedRangeError } = await supabase
                .from('ml_metrics_refresh_jobs')
                .select('result')
                .eq('owner_id', ownerId)
                .eq('date_from', dateFrom)
                .eq('date_to', dateTo)
                .eq('status', 'completed')
                .not('result', 'is', null)
                .order('completed_at', { ascending: false })
                .limit(5);
            if (cachedRangeError) throw cachedRangeError;

            const cached = (cachedRanges || [])
                .map(row => row.result as MLMetricsData)
                .find(Boolean);
            if (cached) return cached;

            // Do not hide an otherwise useful range because one or more dates
            // are still being consolidated. The controller schedules the exact
            // aggregate backfill and the UI receives the available snapshots.
            if (!completedRows.length) {
                throw Object.assign(new Error('O histórico deste período está sendo preparado.'), {
                    status: 409, code: 'METRICS_HISTORY_PREPARING', missingDates,
                });
            }
        }
        const snapshots = completedRows
            .map(row => row.result as MLMetricsData).filter(Boolean);
        if (!snapshots.length) throw Object.assign(new Error('Ainda não há métricas consolidadas para este período.'), { status: 404 });

        const campaignMap = new Map<string, MLCampaign[]>();
        for (const snapshot of snapshots) {
            for (const campaign of snapshot.campaigns || []) {
                const list = campaignMap.get(String(campaign.id)) || [];
                list.push(campaign);
                campaignMap.set(String(campaign.id), list);
            }
        }
        const campaigns = [...campaignMap.values()].map(list => {
            const latest = list[list.length - 1];
            return { ...latest, metrics: this.sumMetrics(list.map(item => item.metrics)) };
        });
        const commerce = snapshots.map(item => item.commerce_summary);
        const csum = (key: keyof MLMetricsData['commerce_summary']) => commerce.reduce(
            (total, item) => total + (typeof item?.[key] === 'number' ? Number(item[key]) : 0), 0);
        const orders = csum('orders');
        const visits = csum('visits');
        const warnings = snapshots.flatMap(item => item.warnings || []).filter((warning, index, all) =>
            all.findIndex(candidate => candidate.code === warning.code && candidate.scope === warning.scope) === index
        ) as MLMetricsWarning[];

        return {
            summary: this.sumMetrics(snapshots.map(item => item.summary)),
            campaigns,
            daily_data: snapshots.flatMap(item => item.daily_data || []).sort((a, b) => a.date.localeCompare(b.date)),
            commerce_summary: {
                revenue: csum('revenue'), orders, units: csum('units'), visits,
                conversion_rate: visits > 0 ? (orders / visits) * 100 : 0,
                cancelled_orders: csum('cancelled_orders'), cancelled_revenue: csum('cancelled_revenue'),
                sale_fees: csum('sale_fees'), shipping_costs: csum('shipping_costs'), ads_cost: csum('ads_cost'),
                marketplace_costs: csum('marketplace_costs'), net_receivable: csum('net_receivable'), warnings,
            },
            partial: missingDates.length > 0 || snapshots.some(item => item.partial),
            warnings,
            missing_dates: missingDates.length ? missingDates : undefined,
        };
    }

    static async dispatch(metricDate: string): Promise<number> {
        const { data: accounts, error } = await supabase.from('ml_tokens')
            .select('owner_id,refresh_fail_count').or('refresh_fail_count.is.null,refresh_fail_count.lt.3');
        if (error) throw error;
        const ownerIds = [...new Set((accounts || []).map(row => row.owner_id).filter(Boolean))];
        if (!ownerIds.length) return 0;

        const { data: direct } = await supabase.from('user_roles').select('user_id,is_active,role')
            .in('user_id', ownerIds).eq('is_active', true).not('role', 'in', '(admin,funcionario)');
        const { data: linked } = await supabase.from('user_roles').select('linked_owner_id,is_active,role')
            .in('linked_owner_id', ownerIds).eq('is_active', true).not('role', 'in', '(admin,funcionario)');
        const active = new Set([...(direct || []).map(r => r.user_id), ...(linked || []).map(r => r.linked_owner_id)]);
        let count = 0;

        for (const ownerId of ownerIds) {
            if (!active.has(ownerId)) continue;
            // D-1 agendado tem precedência sobre backfills solicitados pela tela.
            if (await this.enqueueOwnerDate(ownerId, metricDate, 1, 'daily')) count++;
        }
        return count;
    }

    static async process(job: MetricsDailyJob, sourceRoute = 'worker:metrics-daily'): Promise<void> {
        if (sourceRoute === 'worker:metrics-backfill') await this.waitForDailyPriority();

        const { data: current, error } = await supabase.from('ml_metrics_daily_snapshots')
            .select('id,status,attempts').eq('owner_id', job.ownerId).eq('metric_date', job.metricDate).single();
        if (error) throw error;
        if (current.status === 'completed') return;
        const now = new Date().toISOString();
        const { error: startError } = await supabase.from('ml_metrics_daily_snapshots').update({
            status: 'processing', attempts: Number(current.attempts || 0) + 1,
            started_at: now, error_message: null, updated_at: now,
        }).eq('id', current.id);
        if (startError) throw startError;

        const result = await runWithObservabilityContext({
            request_id: `metrics-daily:${job.ownerId}:${job.metricDate}`, user_id: job.ownerId,
            owner_id: job.ownerId, route: sourceRoute, method: 'JOB',
        }, async () => {
            const { accessToken, mlUserId } = await MLTokenService.getValidAccessToken(job.ownerId, job.ownerId);
            const operationId = metricsDailyOperationId(job.ownerId, job.metricDate);
            return executeOperation({
                type: 'METRICS_REFRESH', operationId,
                actualExecutor: 'WORKER', input: { dateFrom: job.metricDate, dateTo: job.metricDate },
                work: () => MLMetricsService.getMetrics(accessToken, mlUserId, job.metricDate, job.metricDate),
            });
        });
        const completedAt = new Date().toISOString();
        const { error: completeError } = await supabase.from('ml_metrics_daily_snapshots').update({
            status: 'completed', result, partial: result.partial, warnings: result.warnings,
            collected_at: completedAt, error_message: null, updated_at: completedAt,
        }).eq('id', current.id);
        if (completeError) throw completeError;
    }

    static async markFailed(job: MetricsDailyJob, message: string): Promise<void> {
        const { error } = await supabase.from('ml_metrics_daily_snapshots').update({
            status: 'failed', error_message: message.slice(0, 2000), updated_at: new Date().toISOString(),
        }).eq('owner_id', job.ownerId).eq('metric_date', job.metricDate);
        if (error) throw error;
    }
}
