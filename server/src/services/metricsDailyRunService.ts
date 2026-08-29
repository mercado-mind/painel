import { supabase } from '../config/supabase';

type RunSource = 'scheduled_primary' | 'scheduled_fallback' | 'manual';
const TABLE = 'ml_metrics_daily_runs';
const TIME_ZONE = 'America/Sao_Paulo';
const STALE_AFTER_MS = 45 * 60 * 1000;

const localDate = (date = new Date()): string => new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
}).format(date);

export const previousLocalDate = (): string => {
    const parts = localDate().split('-').map(Number);
    return new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] - 1)).toISOString().slice(0, 10);
};

const source = (): RunSource => {
    const value = process.env.METRICS_RUN_SOURCE;
    return value === 'scheduled_primary' || value === 'scheduled_fallback' ? value : 'manual';
};

export class MetricsDailyRunService {
    static async acquire(runDate: string): Promise<boolean> {
        const now = new Date();
        const { data: existing, error } = await supabase.from(TABLE)
            .select('status,heartbeat_at,updated_at').eq('run_date', runDate).maybeSingle();
        if (error) throw error;

        if (!existing) {
            const { error: insertError } = await supabase.from(TABLE).insert({
                run_date: runDate, source: source(), status: 'running',
                started_at: now.toISOString(), heartbeat_at: now.toISOString(), updated_at: now.toISOString(),
            });
            if (!insertError) return true;
            if (insertError.code === '23505') return false;
            throw insertError;
        }
        if (existing.status === 'completed') return false;
        const heartbeat = new Date(existing.heartbeat_at).getTime();
        if (existing.status === 'running' && Number.isFinite(heartbeat) && now.getTime() - heartbeat < STALE_AFTER_MS) return false;

        const { data: takeover, error: takeoverError } = await supabase.from(TABLE).update({
            source: source(), status: 'running', started_at: now.toISOString(), heartbeat_at: now.toISOString(),
            completed_at: null, error_message: null, updated_at: now.toISOString(),
        }).eq('run_date', runDate).eq('updated_at', existing.updated_at).select('run_date').maybeSingle();
        if (takeoverError) throw takeoverError;
        return Boolean(takeover);
    }

    static async heartbeat(runDate: string): Promise<void> {
        const now = new Date().toISOString();
        const { error } = await supabase.from(TABLE).update({ heartbeat_at: now, updated_at: now })
            .eq('run_date', runDate).eq('status', 'running');
        if (error) throw error;
    }

    static async finalize(metricDate: string): Promise<'pending' | 'completed' | 'failed'> {
        const { data, error } = await supabase.from('ml_metrics_daily_snapshots')
            .select('status').eq('metric_date', metricDate);
        if (error) throw error;
        if ((data || []).some(row => row.status === 'queued' || row.status === 'processing')) return 'pending';
        const failed = (data || []).filter(row => row.status === 'failed').length;
        const now = new Date().toISOString();
        const status = failed > 0 ? 'failed' : 'completed';
        const { error: updateError } = await supabase.from(TABLE).update({
            status, heartbeat_at: now, completed_at: now,
            error_message: failed > 0 ? `${failed} snapshot(s) falharam.` : null, updated_at: now,
        }).eq('run_date', metricDate).eq('status', 'running');
        if (updateError) throw updateError;
        return status;
    }
}
