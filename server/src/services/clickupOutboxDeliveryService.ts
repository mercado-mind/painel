import { ClickUpCommandOutboxService } from './clickupCommandOutboxService';
import { MLAuditClickUpTaskService } from './mlAuditClickUpTaskService';

export type PilotDeliveryResult = { claimed: number; delivered: number; retried: number; dead: number };

export function clickUpRetryAt(attempts: number, now = Date.now()): Date {
    const baseMs = Math.min(15 * 60_000, 30_000 * 2 ** Math.max(0, attempts - 1));
    const jitterMs = Math.floor(baseMs * 0.2);
    return new Date(now + baseMs + jitterMs);
}

export class ClickUpOutboxDeliveryService {
    static async processOne(pilotOwnerId: string): Promise<PilotDeliveryResult> {
        const [command] = await ClickUpCommandOutboxService.claimPilotDue(pilotOwnerId);
        const result: PilotDeliveryResult = { claimed: command ? 1 : 0, delivered: 0, retried: 0, dead: 0 };
        if (!command) return result;
        const attempts = command.attempts + 1;
        try {
            if (command.owner_id !== pilotOwnerId || command.command_type !== 'UPSERT_AUDIT_TASK'
                || command.payload?.previewOnly !== false || command.payload?.clickupDeliveryEnabled !== true
                || !command.item_id || typeof command.payload?.issueType !== 'string') {
                throw new Error('Real delivery safety contract rejected command');
            }
            await MLAuditClickUpTaskService.ensureTask(command.owner_id, command.item_id,
                String(command.payload.issueType));
            await ClickUpCommandOutboxService.markDelivered(command.id);
            result.delivered = 1;
        } catch (error: any) {
            const dead = attempts >= 5 || String(error?.message || '').includes('safety contract');
            await ClickUpCommandOutboxService.markRetry(command.id, attempts,
                error?.message || String(error), clickUpRetryAt(attempts), dead);
            if (dead) result.dead = 1;
            else result.retried = 1;
        }
        return result;
    }
}
