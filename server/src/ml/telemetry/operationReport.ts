import { supabase } from '../../config/supabase';

export type RequestObservationRow = {
    occurred_at: string;
    operation_id: string | null;
    operation_type: string | null;
    execution_class: string | null;
    priority: string | null;
    owner_id: string | null;
    event_type: string;
    direction: string;
    provider: string;
    endpoint: string | null;
    status_code: number | null;
    success: boolean | null;
    duration_ms: number | null;
    estimated_requests: number | null;
    actual_requests: number | null;
    estimated_duration_ms: number | null;
};

export type OperationRunReport = {
    operationId: string;
    operationType: string;
    executionClass: string | null;
    priority: string | null;
    ownerId: string | null;
    status: 'completed' | 'failed' | 'incomplete';
    startedAt: string;
    completedAt: string | null;
    estimatedRequests: number;
    actualRequests: number;
    requestDelta: number;
    accuracyPercentage: number;
    estimatedDurationMs: number;
    actualDurationMs: number;
    rateLimitedRequests: number;
    failedProviderRequests: number;
    requestsByEndpoint: Record<string, number>;
};

export type OperationTypeSummary = {
    operationType: string;
    runs: number;
    completed: number;
    failed: number;
    incomplete: number;
    estimatedRequests: number;
    actualRequests: number;
    requestDelta: number;
    averageAccuracyPercentage: number;
    rateLimitedRequests: number;
};

export type OperationReport = {
    generatedAt: string;
    runs: OperationRunReport[];
    summary: {
        totalRuns: number;
        completed: number;
        failed: number;
        incomplete: number;
        estimatedRequests: number;
        actualRequests: number;
        requestDelta: number;
        averageAccuracyPercentage: number;
        rateLimitedRequests: number;
    };
    byOperationType: OperationTypeSummary[];
};

function finiteNumber(value: unknown): number {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
}

function accuracyPercentage(estimated: number, actual: number): number {
    if (estimated === 0 && actual === 0) return 100;
    const denominator = Math.max(estimated, actual, 1);
    return Math.max(0, Math.round((1 - Math.abs(actual - estimated) / denominator) * 10_000) / 100);
}

export function aggregateOperationReport(
    rows: RequestObservationRow[],
    runLimit = 200,
): OperationReport {
    const grouped = new Map<string, RequestObservationRow[]>();

    for (const row of rows) {
        if (!row.operation_id) continue;
        const operationRows = grouped.get(row.operation_id) || [];
        operationRows.push(row);
        grouped.set(row.operation_id, operationRows);
    }

    const runs = Array.from(grouped.entries()).map(([operationId, operationRows]) => {
        const chronological = [...operationRows].sort(
            (a, b) => Date.parse(a.occurred_at) - Date.parse(b.occurred_at),
        );
        const first = chronological[0];
        const inbound = [...chronological].reverse().find(
            (row) => row.event_type === 'backend_request' && row.direction === 'inbound',
        );
        const mlOutbound = chronological.filter(
            (row) => row.event_type === 'api_request' &&
                row.direction === 'outbound' &&
                row.provider === 'mercadolivre',
        );
        const estimatedRequests = Math.max(
            0,
            ...chronological.map((row) => finiteNumber(row.estimated_requests)),
        );
        const reportedActualRequests = Math.max(
            0,
            ...chronological.map((row) => finiteNumber(row.actual_requests)),
        );
        const actualRequests = Math.max(mlOutbound.length, reportedActualRequests);
        const estimatedDurationMs = Math.max(
            0,
            ...chronological.map((row) => finiteNumber(row.estimated_duration_ms)),
        );
        const elapsedMs = Math.max(
            0,
            Date.parse(chronological[chronological.length - 1].occurred_at) -
                Date.parse(first.occurred_at),
        );
        const requestsByEndpoint: Record<string, number> = {};
        for (const row of mlOutbound) {
            const endpoint = row.endpoint || 'unknown';
            requestsByEndpoint[endpoint] = (requestsByEndpoint[endpoint] || 0) + 1;
        }

        let status: OperationRunReport['status'] = 'incomplete';
        if (inbound) status = inbound.success === true ? 'completed' : 'failed';

        return {
            operationId,
            operationType: first.operation_type || 'UNKNOWN',
            executionClass: first.execution_class,
            priority: first.priority,
            ownerId: first.owner_id,
            status,
            startedAt: first.occurred_at,
            completedAt: inbound?.occurred_at || null,
            estimatedRequests,
            actualRequests,
            requestDelta: actualRequests - estimatedRequests,
            accuracyPercentage: accuracyPercentage(estimatedRequests, actualRequests),
            estimatedDurationMs,
            actualDurationMs: inbound?.duration_ms === null || inbound?.duration_ms === undefined
                ? elapsedMs
                : finiteNumber(inbound.duration_ms),
            rateLimitedRequests: mlOutbound.filter((row) => row.status_code === 429).length,
            failedProviderRequests: mlOutbound.filter(
                (row) => row.success === false || finiteNumber(row.status_code) >= 400,
            ).length,
            requestsByEndpoint,
        } satisfies OperationRunReport;
    }).sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt))
        .slice(0, Math.max(1, runLimit));

    const typeGroups = new Map<string, OperationRunReport[]>();
    for (const run of runs) {
        const typeRuns = typeGroups.get(run.operationType) || [];
        typeRuns.push(run);
        typeGroups.set(run.operationType, typeRuns);
    }

    const summarize = (operationRuns: OperationRunReport[]) => {
        const estimatedRequests = operationRuns.reduce((sum, run) => sum + run.estimatedRequests, 0);
        const actualRequests = operationRuns.reduce((sum, run) => sum + run.actualRequests, 0);
        return {
            runs: operationRuns.length,
            completed: operationRuns.filter((run) => run.status === 'completed').length,
            failed: operationRuns.filter((run) => run.status === 'failed').length,
            incomplete: operationRuns.filter((run) => run.status === 'incomplete').length,
            estimatedRequests,
            actualRequests,
            requestDelta: actualRequests - estimatedRequests,
            averageAccuracyPercentage: operationRuns.length
                ? Math.round(
                    operationRuns.reduce((sum, run) => sum + run.accuracyPercentage, 0) /
                    operationRuns.length * 100,
                ) / 100
                : 100,
            rateLimitedRequests: operationRuns.reduce((sum, run) => sum + run.rateLimitedRequests, 0),
        };
    };

    const byOperationType = Array.from(typeGroups.entries())
        .map(([operationType, typeRuns]) => ({
            operationType,
            ...summarize(typeRuns),
        }))
        .sort((a, b) => b.actualRequests - a.actualRequests);

    return {
        generatedAt: new Date().toISOString(),
        runs,
        summary: {
            totalRuns: runs.length,
            ...summarize(runs),
        },
        byOperationType,
    };
}

export type OperationReportFilters = {
    since: string;
    until: string;
    operationType?: string;
    ownerId?: string;
    runLimit?: number;
};

const PAGE_SIZE = 1_000;
const MAX_ROWS = 50_000;

export async function getOperationReport(
    filters: OperationReportFilters,
): Promise<OperationReport> {
    const rows: RequestObservationRow[] = [];

    for (let from = 0; from < MAX_ROWS; from += PAGE_SIZE) {
        let query: any = supabase
            .from('request_observations')
            .select([
                'occurred_at',
                'operation_id',
                'operation_type',
                'execution_class',
                'priority',
                'owner_id',
                'event_type',
                'direction',
                'provider',
                'endpoint',
                'status_code',
                'success',
                'duration_ms',
                'estimated_requests',
                'actual_requests',
                'estimated_duration_ms',
            ].join(','))
            .not('operation_id', 'is', null)
            .gte('occurred_at', filters.since)
            .lte('occurred_at', filters.until);

        if (filters.operationType) query = query.eq('operation_type', filters.operationType);
        if (filters.ownerId) query = query.eq('owner_id', filters.ownerId);

        const { data, error } = await query
            .order('occurred_at', { ascending: false })
            .range(from, from + PAGE_SIZE - 1);

        if (error) throw error;
        const page = (data || []) as RequestObservationRow[];
        rows.push(...page);
        if (page.length < PAGE_SIZE) break;
    }

    return aggregateOperationReport(rows, filters.runLimit || 200);
}

