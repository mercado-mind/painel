import { ClickUpCommandOutboxService } from './clickupCommandOutboxService';

export type PreviewSimulationResult = { claimed: number; simulated: number; failed: number };

export class ClickUpOutboxSimulationService {
    static async processBatch(limit = 20): Promise<PreviewSimulationResult> {
        const commands = await ClickUpCommandOutboxService.claimPreviewDue(limit);
        const result: PreviewSimulationResult = { claimed: commands.length, simulated: 0, failed: 0 };
        for (const command of commands) {
            try {
                if (command.command_type !== 'PREVIEW_AUDIT_TASK' || command.payload?.previewOnly !== true
                    || command.payload?.clickupDeliveryEnabled !== false) {
                    await ClickUpCommandOutboxService.markRetry(command.id, command.attempts + 1,
                        'Preview safety contract rejected command', new Date(Date.now() + 24 * 60 * 60_000), true);
                    result.failed++;
                    continue;
                }
                await ClickUpCommandOutboxService.markPreviewSimulated(command);
                result.simulated++;
            } catch (error: any) {
                await ClickUpCommandOutboxService.markRetry(command.id, command.attempts + 1,
                    error?.message || String(error), new Date(Date.now() + 60_000));
                result.failed++;
            }
        }
        return result;
    }
}
