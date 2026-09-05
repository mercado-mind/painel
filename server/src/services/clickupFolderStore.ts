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

    static async refreshFolders(): Promise<any[]> {
        const folders = await ClickUpService.getFolders();
        await this.upsertFolders(folders);
        return folders;
    }

    /**
     * A carga inicial antiga considerava o cache pronto quando havia qualquer
     * pasta. Clientes criados depois disso nunca entravam no read model.
     * Quando uma pasta conhecida pelo cadastro estiver ausente, atualiza o
     * catálogo completo uma única vez sob lock e confirma sua existência.
     */
    static async ensureFolderSeeded(folderId: string): Promise<any> {
        const findFolder = async () => (await this.getFolders())
            .find((folder: any) => String(folder.id) === String(folderId));
        const cached = await findFolder();
        if (cached) return cached;

        const lease = await LockService.acquireLease(`${INITIAL_SYNC_LOCK}:${folderId}`, 120);
        if (lease) {
            try {
                const afterLock = await findFolder();
                if (afterLock) return afterLock;
                await this.refreshFolders();
            } finally {
                await LockService.releaseLease(lease);
            }
        } else {
            for (let attempt = 0; attempt < 30; attempt++) {
                await new Promise((resolve) => setTimeout(resolve, 1000));
                const folder = await findFolder();
                if (folder) return folder;
            }
        }

        const refreshed = await findFolder();
        if (!refreshed) {
            throw new Error(`A pasta ClickUp ${folderId} vinculada ao cliente nao foi encontrada`);
        }
        return refreshed;
    }

    /** Retorna true quando os dados ja estavam no banco. */
    static async ensureSeeded(): Promise<boolean> {
        if ((await this.getFolders()).length > 0) return true;
        const lease = await LockService.acquireLease(INITIAL_SYNC_LOCK, 120);
        if (lease) {
            try {
                if ((await this.getFolders()).length === 0) {
                    await this.refreshFolders();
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
