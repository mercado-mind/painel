import { Request, Response } from "express";
import { MLRobotService } from "../services/mlRobotService";
import { supabase } from "../config/supabase";

export class MLRobotController {
    /**
     * GET /api/ml/robot/scan
     * Executa a varredura de todos os clientes (Página de Testes)
     * Retorna imediatamente para evitar timeout no cron-job.org
     */
    async scanAll(req: Request, res: Response) {
        try {
            console.log("🤖 Iniciando varredura global (Síncrona)...");
            const results = await MLRobotService.scanAllClients();
            return res.json({ results });
        } catch (error: any) {
            console.error("❌ Erro no controle do robô (scanAll):", error.message);
            return res.status(500).json({ error: "Erro ao executar varredura do robô" });
        }
    }

    /**
     * GET /api/ml/robot/scan/:ownerId
     * Executa a varredura de um único cliente
     */
    async scanSingle(req: Request, res: Response) {
        const { ownerId } = req.params;
        try {
            console.log(`🤖 Iniciando varredura para cliente: ${ownerId}`);
            const result = await MLRobotService.scanSingleClient(ownerId);
            return res.json({ result });
        } catch (error: any) {
            console.error(`❌ Erro no controle do robô (scanSingle) para ${ownerId}:`, error.message);
            return res.status(500).json({ error: "Erro ao executar varredura do cliente" });
        }
    }

    /**
     * GET /api/ml/robot/alerts
     * Retorna os alertas do robô para o cliente logado (apenas não lidos)
     */
    async getAlerts(req: any, res: Response) {
        try {
            const userId = req.user?.id;

            // Buscar vinculado
            const { data: roleData } = await supabase
                .from('user_roles')
                .select('linked_owner_id')
                .eq('user_id', userId)
                .single();

            if (!roleData?.linked_owner_id) {
                return res.json([]);
            }

            const { data, error } = await supabase
                .from('ml_robot_alerts')
                .select('*')
                .eq('owner_id', roleData.linked_owner_id)
                .eq('is_read', false)
                .order('created_at', { ascending: false });

            if (error) throw error;
            return res.json(data);
        } catch (error: any) {
            console.error("Erro ao buscar alertas do robô:", error.message);
            return res.status(500).json({ error: "Erro ao carregar alertas" });
        }
    }

    /**
     * PATCH /api/ml/robot/alerts/:id
     * Marca um alerta como concluído (is_read = true)
     */
    async markAlertRead(req: any, res: Response) {
        try {
            const { id } = req.params;
            const userId = req.user?.id;

            // Verificar permissão via linked_owner_id
            const { data: roleData } = await supabase
                .from('user_roles')
                .select('linked_owner_id')
                .eq('user_id', userId)
                .single();

            if (!roleData?.linked_owner_id) {
                return res.status(403).json({ error: 'Sem permissão para acessar este recurso' });
            }

            // Marcar como lido somente se pertence ao owner do usuário
            const { error: updateError } = await supabase
                .from('ml_robot_alerts')
                .update({ is_read: true })
                .eq('id', id)
                .eq('owner_id', roleData.linked_owner_id);

            if (updateError) throw updateError;

            // BUSCAR detalhes do alerta para extrair MLB e ErrorType (aproximado via título/mensagem)
            const { data: alertData } = await supabase
                .from('ml_robot_alerts')
                .select('mlb_id, title')
                .eq('id', id)
                .single();

            if (alertData && alertData.mlb_id) {
                // Tentar encontrar e atualizar a tarefa do robô para ativar a soneca de 7 dias
                // Vamos atualizar na ml_robot_tasks todos os registros desse MLB para esse Owner
                await supabase
                    .from('ml_robot_tasks')
                    .update({ updated_at: new Date().toISOString() })
                    .eq('owner_id', roleData.linked_owner_id)
                    .eq('mlb_id', alertData.mlb_id);
            }

            return res.json({ success: true });
        } catch (error: any) {
            console.error("Erro ao marcar alerta como concluído:", error.message);
            return res.status(500).json({ error: "Erro ao atualizar alerta" });
        }
    }
}
