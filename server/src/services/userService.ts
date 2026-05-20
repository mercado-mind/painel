import { supabase } from "../config/supabase";
import { logSystemEvent } from "../utils/logger";

export class UserService {
    /**
     * Remove um aluno white label e apenas os clientes white label vinculados a ele.
     * A regra de hierarquia e: aluno_id + user_roles.user_id com linked_owner_id = aluno_id.
     */
    static async deleteEntireUserHierarchy(userId: string) {
        try {
            console.log(`[UserService] Iniciando exclusao white label para: ${userId}`);

            const { data: ownerRole, error: ownerRoleError } = await supabase
                .from("user_roles")
                .select("user_id, role, user_name")
                .eq("user_id", userId)
                .maybeSingle();

            if (ownerRoleError) throw ownerRoleError;

            if (ownerRole?.role !== "aluno_white_label") {
                throw new Error(`Exclusao bloqueada: usuario ${userId} nao e aluno_white_label`);
            }

            const { data: clients, error: clientsError } = await supabase
                .from("user_roles")
                .select("user_id, role, user_name")
                .eq("linked_owner_id", userId)
                .eq("role", "cliente_white_label");

            if (clientsError) throw clientsError;

            const clientIds = (clients || []).map((client) => client.user_id).filter(Boolean);
            const targetUserIds = [userId, ...clientIds];

            console.log(`[UserService] Usuarios alvo: aluno=${userId}, clientes_white_label=${clientIds.length}`);

            await this.detachUsersOutsideDeletionScope(targetUserIds);
            await this.deleteWhiteLabelOwnedData(targetUserIds);

            for (const targetId of targetUserIds) {
                await this.cleanStorage(targetId);
            }

            for (const targetId of [...clientIds, userId]) {
                const { error: deleteError } = await supabase.auth.admin.deleteUser(targetId);

                if (deleteError) {
                    console.error("[UserService] Erro ao deletar no Supabase Auth:", deleteError.message);
                    throw deleteError;
                }
            }

            await logSystemEvent("info", `Exclusao white label concluida para aluno ${userId}`, {
                aluno_id: userId,
                clientes_removidos: clientIds,
                total_usuarios_removidos: targetUserIds.length
            });

            return { success: true, deletedUserIds: targetUserIds };
        } catch (error: any) {
            console.error("[UserService] Erro fatal na exclusao white label:", error.message);
            await logSystemEvent("error", `Falha na exclusao white label do usuario ${userId}: ${error.message}`);
            throw error;
        }
    }

    private static async deleteWhiteLabelOwnedData(targetUserIds: string[]) {
        if (targetUserIds.length === 0) return;

        await this.deleteFromTableByColumn("action_logs", "owner_id", targetUserIds);
        await this.deleteFromTableByColumn("action_logs", "user_id", targetUserIds);
        await this.deleteFromTableByColumn("item_pricing", "owner_id", targetUserIds);
        await this.deleteFromTableByColumn("ml_item_health_cache", "owner_id", targetUserIds);
        await this.deleteFromTableByColumn("ml_listings", "owner_id", targetUserIds);
        await this.deleteFromTableByColumn("ml_robot_alerts", "owner_id", targetUserIds);
        await this.deleteFromTableByColumn("ml_robot_tasks", "owner_id", targetUserIds);
        await this.deleteFromTableByColumn("ml_tokens", "owner_id", targetUserIds);
        await this.deleteFromTableByColumn("plans_action", "owner_id", targetUserIds);

        await this.deleteFromTableByColumn("tarefas_white_label", "aluno_id", targetUserIds);
        await this.deleteFromTableByColumn("tarefas_white_label", "client_id", targetUserIds);
        await this.deleteFromTableByColumn("white_label_forms", "aluno_id", targetUserIds);
    }

    private static async detachUsersOutsideDeletionScope(targetUserIds: string[]) {
        const { data: linkedUsers, error } = await supabase
            .from("user_roles")
            .select("user_id, role, linked_owner_id")
            .in("linked_owner_id", targetUserIds);

        if (error) throw error;

        const targetSet = new Set(targetUserIds);
        const usersToDetach = (linkedUsers || [])
            .map((user) => user.user_id)
            .filter((linkedUserId) => linkedUserId && !targetSet.has(linkedUserId));

        if (usersToDetach.length === 0) return;

        const { error: detachError } = await supabase
            .from("user_roles")
            .update({ linked_owner_id: null })
            .in("user_id", usersToDetach);

        if (detachError) throw detachError;

        console.warn(`[UserService] ${usersToDetach.length} usuarios fora do escopo white label foram desvinculados antes da exclusao.`);
    }

    private static async deleteFromTableByColumn(table: string, column: string, targetUserIds: string[]) {
        const { error, count } = await (supabase
            .from(table) as any)
            .delete({ count: "exact" })
            .in(column, targetUserIds);

        if (error) {
            console.error(`[UserService] Erro ao limpar ${table}.${column}:`, error.message);
            throw error;
        }

        if (count && count > 0) {
            console.log(`[UserService] ${count} registros removidos de ${table}.${column}`);
        }
    }

    private static async cleanStorage(id: string) {
        try {
            const bucket = "white-label-tasks";
            await this.cleanStorageFolder(bucket, id);
            await this.cleanStorageFolder(bucket, `tasks/${id}`);
        } catch (err: any) {
            console.warn("[UserService] Erro nao fatal ao limpar storage:", err.message);
        }
    }

    private static async cleanStorageFolder(bucket: string, folder: string) {
        const { data: files, error } = await supabase.storage.from(bucket).list(folder);

        if (error) throw error;

        if (files && files.length > 0) {
            const filesToRemove = files.map((file) => `${folder}/${file.name}`);
            const { error: removeError } = await supabase.storage.from(bucket).remove(filesToRemove);

            if (removeError) throw removeError;

            console.log(`[UserService] ${files.length} arquivos removidos do storage em ${bucket}/${folder}`);
        }
    }
}
