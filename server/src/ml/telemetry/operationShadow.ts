import { randomUUID } from 'node:crypto';
import { logStructuredEvent } from '../../utils/logger';
import {
    enrichObservabilityContext,
    getObservabilityContext,
} from '../../utils/observability';
import { getOperationDefinition } from '../operations/catalog';
import { getOperationEstimator } from '../operations/estimators';
import { OperationEstimateInput, OperationType } from '../operations/types';

export async function runOperationShadow<T>(
    operationType: OperationType,
    input: OperationEstimateInput,
    work: () => Promise<T>,
): Promise<T> {
    const definition = getOperationDefinition(operationType);
    const estimator = getOperationEstimator(operationType);
    if (!estimator) {
        throw new Error(`No shadow estimator registered for ${operationType}.`);
    }

    const estimate = estimator(input);
    const operationId = randomUUID();
    const startedAt = Date.now();
    const startedAtIso = new Date(startedAt).toISOString();

    enrichObservabilityContext({
        operation_id: operationId,
        operation_type: operationType,
        execution_class: definition.defaultExecutionClass,
        priority: definition.priority,
        estimated_requests: estimate.estimatedRequests.total,
        estimated_duration_ms: estimate.estimatedDurationMs,
        actual_requests: 0,
    });

    void logStructuredEvent('info', `[OPERATION_SHADOW] ${operationType} STARTED`, {
        event_type: 'operation_shadow',
        phase: 'started',
        operation_id: operationId,
        operation_type: operationType,
        execution_class: definition.defaultExecutionClass,
        priority: definition.priority,
        estimated_requests: estimate.estimatedRequests.total,
        estimated_requests_by_endpoint: estimate.estimatedRequests.byEndpoint,
        estimated_duration_ms: estimate.estimatedDurationMs,
        estimate_confidence: estimate.confidence,
        estimate_input: input,
        started_at: startedAtIso,
        shadow_mode: true,
    });

    let status: 'completed' | 'failed' = 'completed';
    try {
        return await work();
    } catch (error) {
        status = 'failed';
        throw error;
    } finally {
        const context = getObservabilityContext();
        const completedAt = Date.now();
        void logStructuredEvent(
            status === 'completed' ? 'info' : 'error',
            `[OPERATION_SHADOW] ${operationType} ${status.toUpperCase()}`,
            {
                event_type: 'operation_shadow',
                phase: status,
                operation_id: operationId,
                operation_type: operationType,
                execution_class: definition.defaultExecutionClass,
                priority: definition.priority,
                estimated_requests: estimate.estimatedRequests.total,
                estimated_requests_by_endpoint: estimate.estimatedRequests.byEndpoint,
                actual_requests: context?.actual_requests || 0,
                estimated_duration_ms: estimate.estimatedDurationMs,
                actual_duration_ms: Math.max(0, completedAt - startedAt),
                estimate_confidence: estimate.confidence,
                estimate_input: input,
                started_at: startedAtIso,
                completed_at: new Date(completedAt).toISOString(),
                shadow_mode: true,
            },
        );
    }
}
