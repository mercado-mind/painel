import { Response } from 'express';
import { AuthenticatedRequest } from '../middlewares/authMiddleware';
import { supabase } from '../config/supabase';
import { getOperationReport } from '../ml/telemetry/operationReport';

export class LogsController {
    private async canViewLogs(userId: string): Promise<boolean> {
        const { data } = await supabase
            .from('user_roles')
            .select('role')
            .eq('user_id', userId)
            .single();

        return !!data && ['admin', 'funcionario'].includes(data.role);
    }

    // GET /api/logs/operations
    async getOperationReport(req: AuthenticatedRequest, res: Response) {
        try {
            const user = req.user;
            if (!user) return res.status(401).json({ error: 'Unauthorized' });
            if (!(await this.canViewLogs(user.id))) {
                return res.status(403).json({ error: 'Forbidden: Admin or Funcionário role required' });
            }

            const now = new Date();
            const defaultSince = new Date(now.getTime() - 24 * 60 * 60 * 1000);
            const parsedSince = new Date(String(req.query.since || defaultSince.toISOString()));
            const parsedUntil = new Date(String(req.query.until || now.toISOString()));

            if (
                Number.isNaN(parsedSince.getTime()) ||
                Number.isNaN(parsedUntil.getTime()) ||
                parsedSince > parsedUntil
            ) {
                return res.status(400).json({ error: 'Intervalo since/until inválido.' });
            }

            const maximumRangeMs = 31 * 24 * 60 * 60 * 1000;
            if (parsedUntil.getTime() - parsedSince.getTime() > maximumRangeMs) {
                return res.status(400).json({ error: 'O período máximo do relatório é de 31 dias.' });
            }

            const requestedLimit = Number(req.query.limit || 200);
            const runLimit = Number.isFinite(requestedLimit)
                ? Math.min(Math.max(Math.floor(requestedLimit), 1), 1_000)
                : 200;

            const report = await getOperationReport({
                since: parsedSince.toISOString(),
                until: parsedUntil.toISOString(),
                operationType: String(req.query.operation_type || '').trim() || undefined,
                ownerId: String(req.query.owner_id || '').trim() || undefined,
                runLimit,
            });

            return res.json({
                filters: {
                    since: parsedSince.toISOString(),
                    until: parsedUntil.toISOString(),
                    operation_type: String(req.query.operation_type || '').trim() || null,
                    owner_id: String(req.query.owner_id || '').trim() || null,
                    limit: runLimit,
                },
                ...report,
            });
        } catch (error: any) {
            console.error('Error generating operation report:', error?.message || error);
            return res.status(500).json({ error: error?.message || 'Erro ao gerar relatório de operações.' });
        }
    }

    // GET /api/logs
    async getLogs(req: AuthenticatedRequest, res: Response) {
        try {
            const user = req.user;

            if (!user) {
                return res.status(401).json({ error: 'Unauthorized' });
            }

            if (!(await this.canViewLogs(user.id))) {
                return res.status(403).json({ error: 'Forbidden: Admin or Funcionário role required' });
            }

            const requestedLimit = Number(req.query.limit || 500);
            const limit = Number.isFinite(requestedLimit)
                ? Math.min(Math.max(Math.floor(requestedLimit), 1), 10000)
                : 500;

            let query: any = supabase
                .from('system_logs')
                .select('*', { count: 'exact' });

            const level = String(req.query.level || '').trim();
            const area = String(req.query.area || '').trim();
            const provider = String(req.query.provider || '').trim();
            const eventType = String(req.query.event_type || '').trim();
            const requestId = String(req.query.request_id || '').trim();
            const statusCode = String(req.query.status_code || '').trim();
            const observability = String(req.query.observability || '').trim();
            const since = String(req.query.since || '').trim();
            const until = String(req.query.until || '').trim();

            if (level && level !== 'all') query = query.eq('level', level);
            if (area && area !== 'all') query = query.eq('context->>area', area);
            if (provider && provider !== 'all') query = query.eq('context->>provider', provider);
            if (eventType && eventType !== 'all') query = query.eq('context->>event_type', eventType);
            if (requestId) query = query.eq('context->>request_id', requestId);
            if (statusCode && statusCode !== 'all') query = query.eq('context->>status_code', statusCode);
            if (observability === 'true') query = query.eq('context->>observability', 'true');
            if (since) {
                const sinceDate = new Date(since);
                if (!Number.isNaN(sinceDate.getTime())) query = query.gte('created_at', sinceDate.toISOString());
            }
            if (until) {
                const untilDate = new Date(until);
                if (!Number.isNaN(untilDate.getTime())) query = query.lte('created_at', untilDate.toISOString());
            }

            const { data: logs, error: logsError, count } = await query
                .order('created_at', { ascending: false })
                .limit(limit);

            if (logsError) {
                console.error("Error fetching logs:", logsError.message || logsError);
                throw logsError;
            }

            return res.json({
                logs: logs || [],
                count: count ?? (logs || []).length,
                limit
            });

        } catch (error: any) {
            console.error("=== ERROR IN GET-LOGS ===");
            console.error(error?.message || error);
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
                console.error("Error deleting system logs:", deleteError.message || deleteError);
                throw deleteError;
            }

            return res.json({
                success: true,
                message: days && days !== 'all'
                    ? `Logs do sistema com mais de ${days} dias removidos`
                    : 'Todos os logs do sistema foram removidos com sucesso'
            });

        } catch (error: any) {
            console.error("=== ERROR IN DELETE-LOGS ===");
            console.error(error?.message || error);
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

            if (!(await this.canViewLogs(user.id))) {
                return res.status(403).json({ error: 'Forbidden: Admin or Funcionário role required' });
            }

            const { data: logs, error: logsError } = await supabase
                .from('action_logs')
                .select('*')
                .order('created_at', { ascending: false })
                .limit(200);

            if (logsError) {
                console.error("Error fetching action logs:", logsError.message || logsError);
                throw logsError;
            }

            return res.json({ logs: logs || [] });

        } catch (error: any) {
            console.error("=== ERROR IN GET-ACTION-LOGS ===");
            console.error(error?.message || error);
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

            if (!(await this.canViewLogs(user.id))) {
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
                console.error("Error deleting action logs:", deleteError.message || deleteError);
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
            console.error(error?.message || error);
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

            const { data: userData } = await supabase
                .from('user_roles')
                .select('user_name')
                .eq('user_id', user.id)
                .single();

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
                console.error("Error creating log:", logError.message || logError);
                throw logError;
            }

            return res.json({
                success: true,
                log
            });

        } catch (error: any) {
            console.error("=== ERROR IN CREATE-LOG ===");
            console.error(error?.message || error);
            return res.status(500).json({ error: error.message || "Erro interno do servidor" });
        }
    }
}
