import { supabase } from "../config/supabase";
import { logSystemEvent } from "../utils/logger";

export class UserService {
    /**
     * Remove o aluno (gestor) do sistema.
     * Graças às Triggers e Foreign Keys CASCADE no banco de dados,
     * todos os clientes e dados vinculados serão removidos automaticamente.
     */
    static async deleteEntireUserHierarchy(userId: string) {
        try {
            console.log(`[UserService] 🚀 Iniciando protocolo de exclusão total para: ${userId}`);

            // 1. Localizar clientes para limpar o Storage deles antes de sumirem do banco
            const { data: clients } = await supabase
                .from('user_roles')
                .select('user_id')
                .eq('linked_owner_id', userId);

            const clientIds = (clients || []).map(c => c.user_id);

            // 2. Limpar Storage (Arquivos) do Gestor e de cada Cliente
            await this.cleanStorage(userId);
            for (const clientId of clientIds) {
                await this.cleanStorage(clientId);
            }

            // 3. Deletar o Gestor da Auth.
            // O Banco de Dados (Postgres) cuidará do resto via Triggers e Cascade:
            // - Deletará os Clientes da auth.users automaticamente.
            // - Deletará registros de todas as tabelas públicas (roles, subscriptions, tokens, etc).
            const { error: deleteError } = await supabase.auth.admin.deleteUser(userId);
            
            if (deleteError) {
                console.error(`[UserService] Erro ao deletar no Supabase Auth:`, deleteError.message);
                throw deleteError;
            }

            logSystemEvent("info", `Exclusão inteligente concluída para o usuário e sua hierarquia: ${userId}`);
            
            return { success: true };
        } catch (error: any) {
            console.error(`[UserService] Erro fatal na exclusão inteligente:`, error.message);
            logSystemEvent("error", `Falha na exclusão inteligente do usuário ${userId}: ${error.message}`);
            throw error;
        }
    }

    /**
     * Limpa arquivos de buckets do Storage associados ao usuário
     */
    private static async cleanStorage(id: string) {
        try {
            const BUCKET = 'white-label-tasks';
            // Listar todos os arquivos na pasta do usuário
            const { data: files, error } = await supabase.storage.from(BUCKET).list(id, {
                recursive: true
            });

            if (error) throw error;

            if (files && files.length > 0) {
                const filesToRemove = files.map(f => `${id}/${f.name}`);
                await supabase.storage.from(BUCKET).remove(filesToRemove);
                console.log(`[UserService] ${files.length} arquivos removidos do storage para: ${id}`);
            }
        } catch (err: any) {
            console.warn(`[UserService] Erro (não fatal) ao limpar storage:`, err.message);
        }
    }
}
