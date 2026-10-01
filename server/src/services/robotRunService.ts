import { supabase } from "../config/supabase";

export type RobotRunSource = "scheduled_primary" | "scheduled_fallback" | "manual";

const RUN_TABLE = "ml_robot_daily_runs";
const STALE_AFTER_MS = 45 * 60 * 1000;

const getRunDate = (): string =>
    new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/Sao_Paulo",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    }).format(new Date());

const getRunSource = (): RobotRunSource => {
    const source = process.env.ROBOT_RUN_SOURCE;
    if (source === "scheduled_primary" || source === "scheduled_fallback" || source === "manual") {
        return source;
    }
    return "manual";
};

export class RobotRunService {
    static async acquireDailyRun(): Promise<boolean> {
        const runDate = getRunDate();
        const now = new Date();
        const source = getRunSource();

        const { data: existing, error: selectError } = await supabase
            .from(RUN_TABLE)
            .select("run_date, status, heartbeat_at, updated_at")
            .eq("run_date", runDate)
            .eq("run_type", "legacy_daily")
            .maybeSingle();

        if (selectError) throw selectError;

        if (!existing) {
            const { error: insertError } = await supabase.from(RUN_TABLE).insert({
                run_date: runDate,
                run_type: "legacy_daily",
                status: "running",
                source,
                started_at: now.toISOString(),
                heartbeat_at: now.toISOString(),
                updated_at: now.toISOString(),
            });

            if (!insertError) {
                console.log(`[ROBOT-RUN] Execução diária adquirida para ${runDate} (${source}).`);
                return true;
            }

            if (insertError.code === "23505") {
                console.log("[ROBOT-RUN] Outra execução adquiriu a trava diária.");
                return false;
            }

            throw insertError;
        }

        if (existing.status === "completed") {
            console.log(`[ROBOT-RUN] O robô já concluiu a execução de ${runDate}. Ignorando duplicidade.`);
            return false;
        }

        const heartbeatAt = new Date(existing.heartbeat_at).getTime();
        const isStale = !Number.isFinite(heartbeatAt) || now.getTime() - heartbeatAt >= STALE_AFTER_MS;

        if (existing.status === "running" && !isStale) {
            console.log(`[ROBOT-RUN] Já existe uma execução ativa para ${runDate}. Ignorando duplicidade.`);
            return false;
        }

        const { data: takeover, error: takeoverError } = await supabase
            .from(RUN_TABLE)
            .update({
                status: "running",
                source,
                started_at: now.toISOString(),
                heartbeat_at: now.toISOString(),
                completed_at: null,
                error_message: null,
                updated_at: now.toISOString(),
            })
            .eq("run_date", runDate)
            .eq("run_type", "legacy_daily")
            .eq("updated_at", existing.updated_at)
            .select("run_date")
            .maybeSingle();

        if (takeoverError) throw takeoverError;

        if (!takeover) {
            console.log("[ROBOT-RUN] Outra execução assumiu a trava diária.");
            return false;
        }

        console.log(`[ROBOT-RUN] Execução anterior estava falha ou sem heartbeat. Contingência assumiu ${runDate}.`);
        return true;
    }

    static async heartbeat(): Promise<void> {
        const now = new Date().toISOString();
        const { error } = await supabase
            .from(RUN_TABLE)
            .update({ heartbeat_at: now, updated_at: now })
            .eq("run_date", getRunDate())
            .eq("run_type", "legacy_daily")
            .eq("status", "running");

        if (error) throw error;
    }

    static async markCompleted(): Promise<void> {
        const now = new Date().toISOString();
        const { error } = await supabase
            .from(RUN_TABLE)
            .update({
                status: "completed",
                heartbeat_at: now,
                completed_at: now,
                error_message: null,
                updated_at: now,
            })
            .eq("run_date", getRunDate())
            .eq("run_type", "legacy_daily")
            .eq("status", "running");

        if (error) throw error;
        console.log("[ROBOT-RUN] Execução diária registrada como concluída.");
    }

    static async markFailed(error: unknown): Promise<void> {
        const now = new Date().toISOString();
        const message = error instanceof Error ? error.message : String(error);

        const { error: updateError } = await supabase
            .from(RUN_TABLE)
            .update({
                status: "failed",
                heartbeat_at: now,
                completed_at: now,
                error_message: message.slice(0, 2000),
                updated_at: now,
            })
            .eq("run_date", getRunDate())
            .eq("run_type", "legacy_daily")
            .eq("status", "running");

        if (updateError) {
            console.error("[ROBOT-RUN] Falha ao registrar erro da execução:", updateError.message);
        }
    }
}
