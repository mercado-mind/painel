import axios from "axios";
import { getListingSyncQueue } from "../queues/robotQueue";
import { supabase } from "../config/supabase";
import { MLListingService } from "./mlListingService";
import { INITIAL_SYNC_STAGES, MLSyncProgressService } from "./mlSyncProgressService";

const jobIdFor = (ownerId: string) => `listing-sync-${ownerId}`;

export class MLListingSyncService {
    static async enqueue(userId: string, ownerId: string) {
        const queue = getListingSyncQueue();
        const jobId = jobIdFor(ownerId);
        const existing = await queue.getJob(jobId);

        if (existing) {
            const state = await existing.getState();
            if (["waiting", "active", "delayed", "prioritized", "waiting-children"].includes(state)) {
                const { data: activeSync } = await supabase
                    .from("ml_sync_jobs")
                    .select("id")
                    .eq("owner_id", ownerId)
                    .in("status", ["queued", "running"])
                    .order("created_at", { ascending: false })
                    .limit(1)
                    .maybeSingle();
                return { jobId, syncJobId: activeSync?.id, status: state, queued: false };
            }
            await existing.remove().catch(() => undefined);
        }

        await supabase
            .from("ml_tokens")
            .update({
                sync_status: "syncing",
                sync_progress: 0,
                updated_at: new Date().toISOString(),
            } as any)
            .eq("owner_id", ownerId);

        const now = new Date().toISOString();
        const { data: syncJob, error: syncJobError } = await supabase
            .from("ml_sync_jobs")
            .insert({
                owner_id: ownerId,
                requested_by: userId,
                bull_job_id: jobId,
                status: "queued",
                stage: "queue",
                progress: 1,
                stages: INITIAL_SYNC_STAGES.map(stage => stage.key === "queue" ? { ...stage, status: "completed" } : stage),
                errors: [],
                created_at: now,
                updated_at: now,
            } as any)
            .select("id")
            .single();
        if (syncJobError) throw syncJobError;

        await queue.add("sync-listings", { userId, ownerId, syncJobId: syncJob.id }, { jobId });
        await this.triggerWorker(ownerId);

        return { jobId, syncJobId: syncJob.id, status: "waiting", queued: true };
    }

    static async process(userId: string, ownerId: string, jobId?: string, syncJobId?: string) {
        console.log(`[MLListingSyncService] Iniciando job ${jobId || "sem-id"} para ${ownerId}`);
        await MLSyncProgressService.update(syncJobId, { status: "running", started_at: new Date().toISOString() });
        return MLListingService.syncListings(userId, ownerId, syncJobId);
    }

    static async markFailed(ownerId: string | undefined, jobId: string | undefined, error: any, syncJobId?: string) {
        if (!ownerId) return;
        await supabase
            .from("ml_tokens")
            .update({
                sync_status: "error",
                sync_progress: 0,
                updated_at: new Date().toISOString(),
            } as any)
            .eq("owner_id", ownerId);

        await MLSyncProgressService.addError(syncJobId, "details", error?.message || "Falha inesperada");
        await MLSyncProgressService.update(syncJobId, {
            status: "failed",
            finished_at: new Date().toISOString(),
        });

        console.error(`[MLListingSyncService] Job ${jobId || "sem-id"} falhou para ${ownerId}:`, error?.message || error);
    }

    private static async triggerWorker(ownerId: string) {
        const githubToken = process.env.GITHUB_TOKEN;
        const githubRepo = process.env.GITHUB_REPO;

        if (!githubToken || !githubRepo) {
            console.warn(`[MLListingSyncService] Worker não disparado para ${ownerId}: GITHUB_TOKEN/GITHUB_REPO ausentes.`);
            return;
        }

        try {
            await axios.post(
                `https://api.github.com/repos/${githubRepo}/dispatches`,
                { event_type: "sync_listings" },
                {
                    headers: {
                        Authorization: `Bearer ${githubToken}`,
                        Accept: "application/vnd.github.v3+json",
                    }
                }
            );
        } catch (error: any) {
            console.error(`[MLListingSyncService] Falha ao disparar worker para ${ownerId}:`, error.response?.data || error.message);
            // O job continua seguro no Redis e poderá ser consumido pelo próximo
            // worker ou por uma execução manual do workflow.
        }
    }
}
