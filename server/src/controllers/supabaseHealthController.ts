import { Response } from 'express';
import { AuthenticatedRequest } from '../middlewares/authMiddleware';
import { supabase } from '../config/supabase';
import { SupabaseHealthService } from '../services/supabaseHealthService';

export class SupabaseHealthController {
    private async canViewInfrastructure(userId: string): Promise<boolean> {
        const { data, error } = await supabase
            .from('user_roles')
            .select('role')
            .eq('user_id', userId)
            .single();

        if (error || !data) return false;
        return ['admin', 'funcionario'].includes(data.role);
    }

    async getHealth(req: AuthenticatedRequest, res: Response) {
        try {
            const user = req.user;

            if (!user) {
                return res.status(401).json({ error: 'Unauthorized' });
            }

            if (!(await this.canViewInfrastructure(user.id))) {
                return res.status(403).json({ error: 'Forbidden: Admin or Funcionário role required' });
            }

            const dashboard = await SupabaseHealthService.getDashboard();
            return res.json(dashboard);
        } catch (error: any) {
            console.error('[SupabaseHealth] Falha ao consultar infraestrutura:', error?.message || error);
            return res.status(500).json({ error: error?.message || 'Erro ao consultar infraestrutura Supabase' });
        }
    }
}
