import { logStructuredEvent } from '../../utils/logger';
import { enrichObservabilityContext, getObservabilityContext } from '../../utils/observability';
import { OperationEstimateInput, OperationType } from '../operations/types';
import { createExecutionPlan } from './orchestrator';

type ExecutableOperation<T> = Readonly<{
    type: OperationType;
    input: OperationEstimateInput;
    operationId?: string;
    actualExecutor?: 'API' | 'WORKER';
    work: () => Promise<T>;
}>;

/**
 * Executa uma operação no processo da API usando o contrato do Orchestrator V1.
 * Operações planejadas para WORKER permanecem explicitamente marcadas como
 * compatibilidade inline até o dispatcher de filas ser conectado.
 */
export async function executeOperation<T>(operation: ExecutableOperation<T>): Promise<T> {
    const plan = createExecutionPlan(operation);
    const startedAt = Date.now();
    const startedAtIso = new Date(startedAt).toISOString();
    const actualExecutor = operation.actualExecutor || 'API';
    const compatibilityMode = plan.executor !== actualExecutor;

    enrichObservabilityContext({
        operation_id: plan.operationId,
        operation_type: plan.operationType,
        execution_class: plan.executionClass,
        priority: plan.priority,
        estimated_requests: plan.estimate.estimatedRequests.total,
        estimated_duration_ms: plan.estimate.estimatedDurationMs,
        actual_requests: 0,
    });

    const baseTelemetry = {
        event_type: 'operation_execution',
        operation_id: plan.operationId,
        operation_type: plan.operationType,
        execution_class: plan.executionClass,
        planned_executor: plan.executor,
        actual_executor: actualExecutor,
        execution_reason: plan.reason,
        execution_compatibility_mode: compatibilityMode,
        priority: plan.priority,
        estimated_requests: plan.estimate.estimatedRequests.total,
        estimated_requests_by_endpoint: plan.estimate.estimatedRequests.byEndpoint,
        estimated_duration_ms: plan.estimate.estimatedDurationMs,
        estimate_confidence: plan.estimate.confidence,
        estimate_input: operation.input,
        started_at: startedAtIso,
        shadow_mode: false,
    };

    void logStructuredEvent('info', `[OPERATION] ${plan.operationType} STARTED`, {
        ...baseTelemetry,
        phase: 'started',
    });

    let status: 'completed' | 'failed' = 'completed';
    try {
        return await operation.work();
    } catch (error) {
        status = 'failed';
        throw error;
    } finally {
        const completedAt = Date.now();
        const context = getObservabilityContext();
        void logStructuredEvent(
            status === 'completed' ? 'info' : 'error',
            `[OPERATION] ${plan.operationType} ${status.toUpperCase()}`,
            {
                ...baseTelemetry,
                phase: status,
                actual_requests: context?.actual_requests || 0,
                actual_duration_ms: Math.max(0, completedAt - startedAt),
                completed_at: new Date(completedAt).toISOString(),
            },
        );
    }
}

export function executeOperationInline<T>(operation: Omit<ExecutableOperation<T>, 'actualExecutor'>): Promise<T> {
    return executeOperation({ ...operation, actualExecutor: 'API' });
}
