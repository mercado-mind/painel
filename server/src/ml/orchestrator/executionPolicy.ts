import { OperationDefinition } from '../operations/types';
import { ExecutionReason, OperationExecutor } from './executionPlan';

export function executionReason(definition: OperationDefinition): ExecutionReason {
    const executionClass = definition.hardExecutionClass || definition.defaultExecutionClass;
    if (executionClass === 'LOCAL') return 'NO_EXTERNAL_REQUESTS';
    if (executionClass === 'BACKGROUND_HEAVY') return 'HARD_BACKGROUND_POLICY';
    if (executionClass === 'BACKGROUND_FAST') return 'DEFAULT_BACKGROUND_POLICY';
    if (definition.priority === 'P1') return 'INTERACTIVE_WRITE';
    return 'IMMEDIATE_RESPONSE';
}

export function operationExecutor(definition: OperationDefinition): OperationExecutor {
    const executionClass = definition.hardExecutionClass || definition.defaultExecutionClass;
    return executionClass === 'BACKGROUND_FAST' || executionClass === 'BACKGROUND_HEAVY'
        ? 'WORKER'
        : 'API';
}

