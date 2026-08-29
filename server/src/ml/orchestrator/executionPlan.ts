import { ExecutionClass, OperationEstimate, OperationType, Priority } from '../operations/types';

export type ExecutionReason =
    | 'NO_EXTERNAL_REQUESTS'
    | 'INTERACTIVE_WRITE'
    | 'IMMEDIATE_RESPONSE'
    | 'DEFAULT_BACKGROUND_POLICY'
    | 'HARD_BACKGROUND_POLICY';

export type OperationExecutor = 'API' | 'WORKER';

export type ExecutionPlan = Readonly<{
    operationId: string;
    operationType: OperationType;
    executionClass: ExecutionClass;
    executor: OperationExecutor;
    priority: Priority;
    reason: ExecutionReason;
    requiresImmediateResponse: boolean;
    estimate: OperationEstimate;
}>;

