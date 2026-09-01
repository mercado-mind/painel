import { supabase } from "../config/supabase";
import { LockService } from "../utils/lock";
import { ClickUpService } from "./clickupService";

const INITIAL_SYNC_LOCK = "clickup-folders-initial-sync";

export class ClickUpFolderStore {
    static async getFolders(): Promise<any[]> {
        const { data, error } = await supabase
            .from("clickup_folders")
            .select("folder_data")
            .order("name", { ascending: true });
        if (error) throw error;
        return (data || []).map((row: any) => row.folder_data);
    }

    static async upsertFolders(folders: any[]): Promise<void> {
        if (!folders.length) return;
        const syncedAt = new Date().toISOString();
        const rows = folders.filter((folder) => folder?.id).map((folder) => ({
            folder_id: String(folder.id),
            name: folder.name || "Sem nome",
            folder_data: folder,
            synced_at: syncedAt,
        }));
        const { error } = await supabase
            .from("clickup_folders")
            .upsert(rows, { onConflict: "folder_id" });
        if (error) throw error;
    }

    /** Retorna true quando os dados ja estavam no banco. */
    static async ensureSeeded(): Promise<boolean> {
        if ((await this.getFolders()).length > 0) return true;
        const lease = await LockService.acquireLease(INITIAL_SYNC_LOCK, 120);
        if (lease) {
            try {
                if ((await this.getFolders()).length === 0) {
                    await this.upsertFolders(await ClickUpService.getFolders());
                }
                return false;
            } finally {
                await LockService.releaseLease(lease);
            }
        }
        for (let attempt = 0; attempt < 30; attempt++) {
            await new Promise((resolve) => setTimeout(resolve, 1000));
            if ((await this.getFolders()).length > 0) return true;
        }
        throw new Error("A sincronizacao inicial das pastas do ClickUp ainda esta em andamento");
    }

    static async getSeededFolders(): Promise<{ folders: any[]; wasSeeded: boolean }> {
        const wasSeeded = await this.ensureSeeded();
        return { folders: await this.getFolders(), wasSeeded };
    }
}
