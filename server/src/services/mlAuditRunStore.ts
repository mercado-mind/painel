import { supabase } from '../config/supabase';

export type MLAuditRunType = 'weekly' | 'new_items' | 'manual';
export type MLAuditRunStatus = 'running' | 'completed' | 'failed';

export interface MLAuditRun {
    run_id: string;
    run_date: string;
    run_type: MLAuditRunType;
    status: MLAuditRunStatus;
    source: 'scheduled_primary' | 'scheduled_fallback' | 'manual';
    items_total: number;
    items_processed: number;
    items_failed: number;
    metadata: Record<string, unknown>;
}

export interface StartAuditRunInput {
    runDate: string;
    runType: MLAuditRunType;
    source: MLAuditRun['source'];
    scheduledFor?: string;
    metadata?: Record<string, unknown>;
}

export class MLAuditRunStore {
    static async get(runId: string): Promise<MLAuditRun> {
        const { data, error } = await supabase.from('ml_robot_daily_runs')
            .select('*').eq('run_id', runId).single();
        if (error) throw error;
        return data as MLAuditRun;
    }

    static async start(input: StartAuditRunInput): Promise<MLAuditRun> {
        if (input.runType !== 'manual') {
            const { data: existing, error: lookupError } = await supabase
                .from('ml_robot_daily_runs')
                .select('*')
                .eq('run_date', input.runDate)
                .eq('run_type', input.runType)
                .maybeSingle();

            if (lookupError) throw lookupError;
            if (existing) return existing as MLAuditRun;
        }

        const now = new Date().toISOString();
        const { data, error } = await supabase
            .from('ml_robot_daily_runs')
            .insert({
                run_date: input.runDate,
                run_type: input.runType,
                source: input.source,
                status: 'running',
                scheduled_for: input.scheduledFor || now,
                started_at: now,
                heartbeat_at: now,
                updated_at: now,
                metadata: input.metadata || {},
            })
            .select('*')
            .single();

        if (error) {
            // A scheduled run can be inserted concurrently by another dispatcher.
            if (error.code === '23505' && input.runType !== 'manual') {
                const { data: winner, error: winnerError } = await supabase
                    .from('ml_robot_daily_runs')
                    .select('*')
                    .eq('run_date', input.runDate)
                    .eq('run_type', input.runType)
                    .single();
                if (winnerError) throw winnerError;
                return winner as MLAuditRun;
            }
            throw error;
        }

        return data as MLAuditRun;
    }

    static async heartbeat(runId: string): Promise<void> {
        const now = new Date().toISOString();
        const { error } = await supabase
            .from('ml_robot_daily_runs')
            .update({ heartbeat_at: now, updated_at: now })
            .eq('run_id', runId)
            .eq('status', 'running');
        if (error) throw error;
    }

    static async updateMetadata(runId: string, metadata: Record<string, unknown>): Promise<void> {
        const { error } = await supabase.from('ml_robot_daily_runs')
            .update({ metadata, updated_at: new Date().toISOString() })
            .eq('run_id', runId).eq('status', 'running');
        if (error) throw error;
    }

    static async setTotals(runId: string, accounts: number, items: number): Promise<void> {
        const { error } = await supabase
            .from('ml_robot_daily_runs')
            .update({
                accounts_enqueued: Math.max(0, accounts),
                items_total: Math.max(0, items),
                updated_at: new Date().toISOString(),
            })
            .eq('run_id', runId)
            .eq('status', 'running');
        if (error) throw error;
    }

    static async finish(runId: string, status: Exclude<MLAuditRunStatus, 'running'>, summary: {
        processed: number;
        failed: number;
        error?: string;
        metadata?: Record<string, unknown>;
    }): Promise<void> {
        const now = new Date().toISOString();
        const { error } = await supabase
            .from('ml_robot_daily_runs')
            .update({
                status,
                items_processed: Math.max(0, summary.processed),
                items_failed: Math.max(0, summary.failed),
                error_message: summary.error?.slice(0, 2000) || null,
                metadata: summary.metadata || {},
                heartbeat_at: now,
                completed_at: now,
                updated_at: now,
            })
            .eq('run_id', runId)
            .eq('status', 'running');
        if (error) throw error;
    }
}
