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
     * Retorna os alertas do robô para o cliente logado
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
                .order('created_at', { ascending: false })
                .limit(20);

            if (error) throw error;
            return res.json(data);
        } catch (error: any) {
            console.error("Erro ao buscar alertas do robô:", error.message);
            return res.status(500).json({ error: "Erro ao carregar alertas" });
        }
    }
}
