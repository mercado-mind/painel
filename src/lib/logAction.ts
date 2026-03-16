import { apiPost } from './api';

export interface LogActionParams {
    owner_id: string;
    action_type: string;
    action_details?: any;
}

export async function logAction(params: LogActionParams): Promise<void> {
    try {
        await apiPost('/api/logs/actions', params);
    } catch (error) {
        console.error('Error logging action:', error);
        // Don't throw - logging should not break the main flow
    }
}
