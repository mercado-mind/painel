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
                // Admin/funcionário veem apenas contas de clientes de gestão (role = 'cliente')
                const { data: managementRoles } = await supabase
                    .from('user_roles')
                    .select('linked_owner_id')
                    .eq('role', 'cliente');

                const managementOwnerIds = (managementRoles || [])
                    .map((r: any) => r.linked_owner_id)
                    .filter((id: string | null) => !!id);

                // Passo 2: filtrar ml_tokens por esses IDs
                query = supabase
                    .from('ml_tokens')
                    .select('owner_id, ml_user_id, ml_user_data, client_name, tax_rate, health_threshold, experience_threshold, low_stock_threshold, is_robot_active, list_id, anuncios, pesquisa_mercado, reunioes, plano, format_contrat, data_inicio, data_conclusao');

                if (managementOwnerIds.length > 0) {
                    query = query.in('owner_id', managementOwnerIds);
                } else {
                    return res.json({ accounts: [] });
                }
            } else if (roleData && (roleData.role === 'cliente' || roleData.role === 'cliente_saas')) {
                // Ao ser cliente, vê sua própria conta
                const ownerId = roleData.linked_owner_id || userId;
                query = supabase
                    .from('ml_tokens')
                    .select('owner_id, ml_user_id, ml_user_data, client_name, tax_rate, health_threshold, experience_threshold, low_stock_threshold, is_robot_active, list_id, anuncios, pesquisa_mercado, reunioes, plano, format_contrat, data_inicio, data_conclusao')
                    .eq('owner_id', ownerId);
            } else {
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
            let finalAccounts = [];

            const { data: clientRoles } = await supabase
                .from('user_roles')
                .select('user_id, linked_owner_id, is_active, market_research_extra_access')
                .eq('role', 'cliente');

            const { data: authUsers } = await supabase.auth.admin.listUsers({
                perPage: 1000
            });

            finalAccounts = (accounts || []).map((acc: any) => {
                const role = clientRoles?.find(r => r.linked_owner_id === acc.owner_id);
                const authUser = (role && authUsers?.users) ? authUsers.users.find(u => u.id === role.user_id) : null;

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
                    is_active: role?.is_active ?? true,
                    market_research_extra_access: role?.market_research_extra_access ?? false,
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
