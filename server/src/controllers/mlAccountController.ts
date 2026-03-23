import { Response } from "express";
import { AuthenticatedRequest } from "../middlewares/authMiddleware";
import { supabase } from "../config/supabase";

export class MLAccountController {

    /**
     * GET /api/ml/accounts
     * Lista todas as contas do Mercado Livre vinculadas ao usuário.
     * Não retorna tokens sensíveis.
     */
    async getAllAccounts(req: AuthenticatedRequest, res: Response) {
        try {
            const userId = req.user!.id;

            // 1. Verificar role do usuário
            const { data: roleData } = await supabase
                .from('user_roles')
                .select('role, linked_owner_id')
                .eq('user_id', userId)
                .single();

            let query: any;

            // 2. Aplicar filtros baseados na role
            if (roleData && ['admin', 'funcionario'].includes(roleData.role)) {
                // Admin/funcionário veem todas as contas cadastradas para gerenciar
                query = supabase
                    .from('ml_tokens')
                    .select('owner_id, ml_user_id, ml_user_data, client_name, tax_rate, health_threshold, experience_threshold, low_stock_threshold, is_robot_active, list_id, anuncios, pesquisa_mercado, reunioes, plano, format_contrat, data_inicio, data_conclusao');
            } else if (roleData && roleData.role === 'aluno_white_label') {
                // Aluno White Label (Gestor) vê as contas de seus clientes vinculados
                const { data: clients } = await supabase
                    .from('user_roles')
                    .select('user_id')
                    .eq('linked_owner_id', userId);
                
                const clientIds = (clients || []).map(c => c.user_id);
                clientIds.push(userId); // Ver a própria conta também

                query = supabase
                    .from('ml_tokens')
                    .select('owner_id, ml_user_id, ml_user_data, client_name, tax_rate, health_threshold, experience_threshold, low_stock_threshold, is_robot_active, list_id, anuncios, pesquisa_mercado, reunioes, plano, format_contrat, data_inicio, data_conclusao')
                    .in('owner_id', clientIds);
            } else if (roleData && (roleData.role === 'cliente' || roleData.role === 'cliente_saas' || roleData.role === 'cliente_white_label')) {
                // Ao ser cliente, vê sua própria conta
                // White Label clients always see their own tokens (owner_id === userId)
                // Regular clients see linked account (gestor) or their own
                const ownerId = (roleData.role === 'cliente_white_label') ? userId : (roleData.linked_owner_id || userId);
                
                query = supabase
                    .from('ml_tokens')
                    .select('owner_id, ml_user_id, ml_user_data, client_name, tax_rate, health_threshold, experience_threshold, low_stock_threshold, is_robot_active, list_id, anuncios, pesquisa_mercado, reunioes, plano, format_contrat, data_inicio, data_conclusao')
                    .eq('owner_id', ownerId);
            } else {
                // Fallback: carregar pela própria ID
                query = supabase
                    .from('ml_tokens')
                    .select('owner_id, ml_user_id, ml_user_data, client_name, tax_rate, health_threshold, experience_threshold, low_stock_threshold, is_robot_active, list_id, anuncios, pesquisa_mercado, reunioes, plano, format_contrat, data_inicio, data_conclusao')
                    .eq('owner_id', userId);
            }

            const { data: accounts, error } = await query;

            if (error) {
                console.error("Erro Supabase:", error);
                throw new Error("Falha ao consultar banco de dados");
            }

            

            // 3. Buscar informações adicionais de roles
            const { data: clientRoles } = await supabase
                .from('user_roles')
                .select('user_id, linked_owner_id, is_active, market_research_extra_access, role')
                .in('role', ['cliente', 'cliente_saas', 'cliente_white_label']);

            const { data: authUsers } = await supabase.auth.admin.listUsers({
                perPage: 1000
            });

            const finalAccounts = (accounts || []).map((acc: any) => {
                // Find roles: match by user_id preferably, then linked_owner_id
                const roleData = clientRoles?.find(r => r.user_id === acc.owner_id || r.linked_owner_id === acc.owner_id);
                const authUser = (roleData && authUsers?.users) ? (authUsers.users as any[]).find(u => u.id === roleData.user_id) : null;

                // Limpar ml_user_data para conter apenas o básico
                const mlUserData = acc.ml_user_data ? {
                    nickname: acc.ml_user_data.nickname,
                    first_name: acc.ml_user_data.first_name,
                    last_name: acc.ml_user_data.last_name,
                    email: acc.ml_user_data.email
                } : null;

                return {
                    owner_id: acc.owner_id,
                    ml_user_id: acc.ml_user_id,
                    client_name: acc.client_name,
                    tax_rate: acc.tax_rate,
                    ml_user_data: mlUserData,
                    auth_email: authUser?.email || acc.ml_user_data?.email || null,
                    is_active: roleData?.is_active ?? true,
                    market_research_extra_access: roleData?.market_research_extra_access ?? false,
                    role: roleData?.role || (acc.owner_id === acc.ml_user_id ? 'cliente_saas' : 'cliente'), // Fallback de role
                    health_threshold: acc.health_threshold,
                    experience_threshold: acc.experience_threshold,
                    low_stock_threshold: acc.low_stock_threshold,
                    is_robot_active: acc.is_robot_active,
                    list_id: acc.list_id,
                    anuncios: acc.anuncios,
                    pesquisa_mercado: acc.pesquisa_mercado,
                    reunioes: acc.reunioes,
                    plano: acc.plano,
                    format_contrat: acc.format_contrat,
                    data_inicio: acc.data_inicio,
                    data_conclusao: acc.data_conclusao,
                    extra_cost: acc.extra_cost
                };
            });

            return res.json({
                accounts: finalAccounts
            });

        } catch (error: unknown) {
            console.error("Erro ao buscar contas ML:", error);
            return res.status(500).json({ error: "Erro ao buscar contas vinculadas" });
        }
    }
}
