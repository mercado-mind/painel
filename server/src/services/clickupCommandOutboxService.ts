import { createHash } from 'node:crypto';
import { supabase } from '../config/supabase';

export type ClickUpCommandStatus = 'pending' | 'processing' | 'delivered' | 'simulated' | 'retry' | 'dead';

export interface ClickUpOutboxCommand {
    id: string;
    idempotency_key: string;
    owner_id: string;
    item_id: string | null;
    command_type: string;
    payload: Record<string, unknown>;
    status: ClickUpCommandStatus;
    attempts: number;
    next_attempt_at: string;
}

export function buildClickUpCommandKey(parts: {
    ownerId: string;
    itemId?: string | null;
    commandType: string;
    issueType: string;
    issueVersion: string;
}): string {
    const raw = [parts.ownerId, parts.itemId || '-', parts.commandType, parts.issueType, parts.issueVersion].join('|');
    return createHash('sha256').update(raw).digest('hex');
}

export class ClickUpCommandOutboxService {
    static async enqueueMany(inputs: Array<{
        ownerId: string;
        itemId?: string | null;
        commandType: string;
        issueType: string;
        issueVersion: string;
        payload: Record<string, unknown>;
    }>): Promise<number> {
        if (!inputs.length) return 0;
        const now = new Date().toISOString();
        const rows = inputs.map((input) => ({
            idempotency_key: buildClickUpCommandKey(input),
            owner_id: input.ownerId,
            item_id: input.itemId || null,
            command_type: input.commandType,
            payload: input.payload,
            status: 'pending',
            next_attempt_at: now,
            updated_at: now,
        }));
        const { error } = await supabase.from('clickup_command_outbox')
            .upsert(rows, { onConflict: 'idempotency_key', ignoreDuplicates: true });
        if (error) throw error;
        return rows.length;
    }

    static async enqueue(input: {
        ownerId: string;
        itemId?: string | null;
        commandType: string;
        issueType: string;
        issueVersion: string;
        payload: Record<string, unknown>;
    }): Promise<ClickUpOutboxCommand> {
        const idempotencyKey = buildClickUpCommandKey(input);
        const row = {
            idempotency_key: idempotencyKey,
            owner_id: input.ownerId,
            item_id: input.itemId || null,
            command_type: input.commandType,
            payload: input.payload,
            status: 'pending',
            next_attempt_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
        };

        const { error: insertError } = await supabase
            .from('clickup_command_outbox')
            .upsert(row, { onConflict: 'idempotency_key', ignoreDuplicates: true });
        if (insertError) throw insertError;

        const { data, error } = await supabase
            .from('clickup_command_outbox')
            .select('*')
            .eq('idempotency_key', idempotencyKey)
            .single();
        if (error) throw error;
        return data as ClickUpOutboxCommand;
    }

    static async claimDue(limit = 1, now = new Date()): Promise<ClickUpOutboxCommand[]> {
        const safeLimit = Math.min(20, Math.max(1, Math.trunc(limit)));
        const { data, error } = await supabase.rpc('claim_clickup_outbox_commands', {
            p_limit: safeLimit,
            p_now: now.toISOString(),
        });
        if (error) throw error;
        return (data || []) as ClickUpOutboxCommand[];
    }

    static async claimPreviewDue(limit = 1, now = new Date()): Promise<ClickUpOutboxCommand[]> {
        const safeLimit = Math.min(20, Math.max(1, Math.trunc(limit)));
        const { data, error } = await supabase.rpc('claim_clickup_preview_outbox_commands', {
            p_limit: safeLimit,
            p_now: now.toISOString(),
        });
        if (error) throw error;
        return (data || []) as ClickUpOutboxCommand[];
    }

    static async claimPilotDue(ownerId: string, now = new Date()): Promise<ClickUpOutboxCommand[]> {
        if (!/^[0-9a-f-]{36}$/i.test(ownerId)) throw new Error('Invalid pilot owner ID');
        const { data, error } = await supabase.rpc('claim_clickup_pilot_outbox_command', {
            p_owner_id: ownerId, p_now: now.toISOString(),
        });
        if (error) throw error;
        return (data || []) as ClickUpOutboxCommand[];
    }

    static async markPreviewSimulated(command: ClickUpOutboxCommand): Promise<void> {
        if (command.command_type !== 'PREVIEW_AUDIT_TASK') {
            throw new Error(`Refusing to simulate non-preview command ${command.command_type}`);
        }
        const now = new Date().toISOString();
        const { error } = await supabase.from('clickup_command_outbox').update({
            status: 'simulated',
            delivered_at: null,
            last_error: null,
            updated_at: now,
            payload: { ...command.payload, simulation: {
                simulatedAt: now, clickupRequestSent: false, result: 'accepted-without-delivery',
            } },
        }).eq('id', command.id).eq('status', 'processing').eq('command_type', 'PREVIEW_AUDIT_TASK');
        if (error) throw error;
    }

    static async markDelivered(id: string): Promise<void> {
        const now = new Date().toISOString();
        const { error } = await supabase
            .from('clickup_command_outbox')
            .update({ status: 'delivered', delivered_at: now, last_error: null, updated_at: now })
            .eq('id', id)
            .eq('status', 'processing');
        if (error) throw error;
    }

    static async markRetry(id: string, attempts: number, message: string, retryAt: Date, dead = false): Promise<void> {
        const { error } = await supabase
            .from('clickup_command_outbox')
            .update({
                status: dead ? 'dead' : 'retry',
                attempts: Math.max(1, attempts),
                next_attempt_at: retryAt.toISOString(),
                last_error: message.slice(0, 2000),
                updated_at: new Date().toISOString(),
            })
            .eq('id', id)
            .eq('status', 'processing');
        if (error) throw error;
    }
}
