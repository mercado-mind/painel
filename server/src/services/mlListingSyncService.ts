import axios from "axios";
import { getListingSyncQueue } from "../queues/robotQueue";
import { supabase } from "../config/supabase";
import { MLListingService } from "./mlListingService";

const jobIdFor = (ownerId: string) => `listing-sync-${ownerId}`;

export class MLListingSyncService {
    static async enqueue(userId: string, ownerId: string) {
        const queue = getListingSyncQueue();
        const jobId = jobIdFor(ownerId);
        const existing = await queue.getJob(jobId);

        if (existing) {
            const state = await existing.getState();
            if (["waiting", "active", "delayed", "prioritized", "waiting-children"].includes(state)) {
                return { jobId, status: state, queued: false };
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

        await queue.add("sync-listings", { userId, ownerId }, { jobId });
        await this.triggerWorker(ownerId);

        return { jobId, status: "waiting", queued: true };
    }

    static async process(userId: string, ownerId: string, jobId?: string) {
        console.log(`[MLListingSyncService] Iniciando job ${jobId || "sem-id"} para ${ownerId}`);
        return MLListingService.syncListings(userId, ownerId);
    }

    static async markFailed(ownerId: string | undefined, jobId: string | undefined, error: any) {
        if (!ownerId) return;
        await supabase
            .from("ml_tokens")
            .update({
                sync_status: "error",
                sync_progress: 0,
                updated_at: new Date().toISOString(),
            } as any)
            .eq("owner_id", ownerId);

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
