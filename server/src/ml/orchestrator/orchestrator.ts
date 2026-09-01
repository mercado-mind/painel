import { randomUUID } from 'node:crypto';
import { getOperationDefinition } from '../operations/catalog';
import { getOperationEstimator } from '../operations/estimators';
import { OperationEstimateInput, OperationType } from '../operations/types';
import { ExecutionPlan } from './executionPlan';
import { executionReason, operationExecutor } from './executionPolicy';

export type OperationRequest = Readonly<{
    type: OperationType;
    input: OperationEstimateInput;
    operationId?: string;
}>;

export function createExecutionPlan(request: OperationRequest): ExecutionPlan {
    const definition = getOperationDefinition(request.type);
    const estimator = getOperationEstimator(request.type);
    if (!estimator) throw new Error(`No estimator registered for ${request.type}.`);

    return Object.freeze({
        operationId: request.operationId || randomUUID(),
        operationType: request.type,
        executionClass: definition.hardExecutionClass || definition.defaultExecutionClass,
        executor: operationExecutor(definition),
        priority: definition.priority,
        reason: executionReason(definition),
        requiresImmediateResponse: definition.requiresImmediateResponse,
        estimate: estimator(request.input),
    });
}
