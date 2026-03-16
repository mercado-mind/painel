import { Response } from 'express';
import { AuthenticatedRequest } from '../middlewares/authMiddleware';
import { supabase } from '../config/supabase';

export class LogsController {
    // GET /api/logs
    async getLogs(req: AuthenticatedRequest, res: Response) {
        try {
            const user = req.user;

            if (!user) {
                return res.status(401).json({ error: 'Unauthorized' });
            }

            // Validate user has admin or funcionario role
            const { data: userRoleData, error: userRoleError } = await supabase
                .from('user_roles')
                .select('role')
                .eq('user_id', user.id)
                .single();

            if (userRoleError || !userRoleData || !['admin', 'funcionario'].includes(userRoleData.role)) {
                return res.status(403).json({ error: 'Forbidden: Admin or Funcionário role required' });
            }

            // Get logs ordered by created_at descending
            const { data: logs, error: logsError } = await supabase
                .from('system_logs')
                .select('*')
                .order('created_at', { ascending: false })
                .limit(200);

            if (logsError) {
                console.error("Error fetching logs:", logsError);
                throw logsError;
            }

            return res.json({ logs: logs || [] });

        } catch (error: any) {
            console.error("=== ERROR IN GET-LOGS ===");
            console.error(error);
            return res.status(500).json({ error: error.message || "Erro interno do servidor" });
        }
    }

    // DELETE /api/logs
    async deleteAllLogs(req: AuthenticatedRequest, res: Response) {
        try {
            const user = req.user;
            const days = req.query.days; // opcional: 7, 15, 30 ou 'all'

            if (!user) {
                return res.status(401).json({ error: 'Unauthorized' });
            }

            // Validate user has admin role
            const { data: userRoleData, error: userRoleError } = await supabase
                .from('user_roles')
                .select('role')
                .eq('user_id', user.id)
                .single();

            if (userRoleError || !userRoleData || userRoleData.role !== 'admin') {
                return res.status(403).json({ error: 'Forbidden: Admin role required' });
            }

            let query = supabase.from('system_logs').delete();

            if (days && days !== 'all') {
                const date = new Date();
                date.setDate(date.getDate() - Number(days));
                query = query.lt('created_at', date.toISOString());
                console.log(`Deleting system logs older than ${days} days...`);
            } else {
                query = query.neq('id', '0');
                console.log("Deleting all system logs...");
            }

            const { error: deleteError } = await query;

            if (deleteError) {
                console.error("Error deleting system logs:", deleteError);
                throw deleteError;
            }

            return res.json({
                success: true,
                message: days && days !== 'all' 
                    ? `Logs do sistema com mais de ${days} dias removidos` 
                    : 'Todos os logs do sistema foram removidios com sucesso'
            });

        } catch (error: any) {
            console.error("=== ERROR IN DELETE-LOGS ===");
            console.error(error);
            return res.status(500).json({ error: error.message || "Erro interno do servidor" });
        }
    }

    // GET /api/logs/actions
    async getActionLogs(req: AuthenticatedRequest, res: Response) {
        try {
            const user = req.user;

            if (!user) {
                return res.status(401).json({ error: 'Unauthorized' });
            }

            // Validate user has admin or funcionario role
            const { data: userRoleData, error: userRoleError } = await supabase
                .from('user_roles')
                .select('role')
                .eq('user_id', user.id)
                .single();

            if (userRoleError || !userRoleData || !['admin', 'funcionario'].includes(userRoleData.role)) {
                return res.status(403).json({ error: 'Forbidden: Admin or Funcionário role required' });
            }

            // Get action logs ordered by created_at descending
            const { data: logs, error: logsError } = await supabase
                .from('action_logs')
                .select('*')
                .order('created_at', { ascending: false })
                .limit(200);

            if (logsError) {
                console.error("Error fetching action logs:", logsError);
                throw logsError;
            }

            return res.json({ logs: logs || [] });

        } catch (error: any) {
            console.error("=== ERROR IN GET-ACTION-LOGS ===");
            console.error(error);
            return res.status(500).json({ error: error.message || "Erro interno do servidor" });
        }
    }

    // DELETE /api/logs/actions
    async deleteActionLogs(req: AuthenticatedRequest, res: Response) {
        try {
            const user = req.user;
            const days = req.query.days; // opcional: 7, 15, 30 ou 'all'

            if (!user) {
                return res.status(401).json({ error: 'Unauthorized' });
            }

            // Validate user has admin or funcionario role
            const { data: userRoleData, error: userRoleError } = await supabase
                .from('user_roles')
                .select('role')
                .eq('user_id', user.id)
                .single();

            if (userRoleError || !userRoleData || !['admin', 'funcionario'].includes(userRoleData.role)) {
                return res.status(403).json({ error: 'Forbidden: Admin or Funcionário role required' });
            }

            let query = supabase.from('action_logs').delete();

            if (days && days !== 'all') {
                const date = new Date();
                date.setDate(date.getDate() - Number(days));
                query = query.lt('created_at', date.toISOString());
                console.log(`Deleting action logs older than ${days} days (before ${date.toISOString()})...`);
            } else {
                query = query.neq('id', '00000000-0000-0000-0000-000000000000');
                console.log("Deleting all action logs...");
            }

            const { error: deleteError } = await query;

            if (deleteError) {
                console.error("Error deleting action logs:", deleteError);
                throw deleteError;
            }

            return res.json({
                success: true,
                message: days && days !== 'all' 
                    ? `Logs com mais de ${days} dias foram removidos` 
                    : 'Todos os logs de ações foram removidos com sucesso'
            });

        } catch (error: any) {
            console.error("=== ERROR IN DELETE-ACTION-LOGS ===");
            console.error(error);
            return res.status(500).json({ error: error.message || "Erro interno do servidor" });
        }
    }

    // POST /api/logs
    async createLog(req: AuthenticatedRequest, res: Response) {
        try {
            const user = req.user;

            if (!user) {
                return res.status(401).json({ error: 'Unauthorized' });
            }

            const { owner_id, action_type, action_details } = req.body;

            if (!owner_id || !action_type) {
                return res.status(400).json({ error: 'owner_id e action_type são obrigatórios' });
            }

            // Get user name
            const { data: userData } = await supabase
                .from('user_roles')
                .select('user_name')
                .eq('user_id', user.id)
                .single();

            // Insert log
            const { data: log, error: logError } = await supabase
                .from('action_logs')
                .insert({
                    owner_id,
                    user_id: user.id,
                    user_name: userData?.user_name || 'Usuário',
                    action_type,
                    action_details: action_details || {},
                    created_at: new Date().toISOString()
                })
                .select()
                .single();

            if (logError) {
                console.error("Error creating log:", logError);
                throw logError;
            }

            return res.json({
                success: true,
                log
            });

        } catch (error: any) {
            console.error("=== ERROR IN CREATE-LOG ===");
            console.error(error);
            return res.status(500).json({ error: error.message || "Erro interno do servidor" });
        }
    }
}
