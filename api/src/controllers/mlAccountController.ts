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
                // Passo 1: buscar todos os linked_owner_id dos clientes de gestão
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
                    .select('*');

                if (managementOwnerIds.length > 0) {
                    query = query.in('owner_id', managementOwnerIds);
                } else {
                    // Se não houver clientes de gestão, retorna vazio
                    return res.json({ accounts: [] });
                }
            } else if (roleData && (roleData.role === 'cliente' || roleData.role === 'cliente_asaas')) {
                // Cliente de gestão ou SaaS vê apenas sua própria conta
                const ownerId = roleData.linked_owner_id || userId;
                query = supabase
                    .from('ml_tokens')
                    .select('*')
                    .eq('owner_id', ownerId);
            } else {
                // Fallback
                query = supabase
                    .from('ml_tokens')
                    .select('*')
                    .eq('owner_id', userId);
            }

            const { data: accounts, error } = await query;

            if (error) {
                console.error("Erro Supabase:", error);
                throw new Error("Falha ao consultar banco de dados");
            }

            // 3. Buscar e-mails do Supabase Auth para exibir o e-mail real do usuário
            // Isso evita mostrar apenas o e-mail do Mercado Livre que pode ser diferente
            let accountsWithAuthEmail = accounts || [];

            try {
                // Buscar todos os usuários e roles para mapear os e-mails
                // Nota: listUsers tem paginação, perPage: 1000 deve cobrir a maioria dos casos de uso atuais
                const { data: authUsers } = await supabase.auth.admin.listUsers({
                    perPage: 1000
                });

                const { data: clientRoles } = await supabase
                    .from('user_roles')
                    .select('user_id, linked_owner_id, is_active, market_research_extra_access')
                    .in('role', ['cliente', 'cliente_asaas']);

                if (authUsers?.users && clientRoles) {
                    accountsWithAuthEmail = (accounts || []).map((acc: any) => {
                        const role = clientRoles.find(r => r.linked_owner_id === acc.owner_id);
                        const authUser = role ? authUsers.users.find(u => u.id === role.user_id) : null;

                        return {
                            ...acc,
                            auth_email: authUser?.email || acc.ml_user_data?.email || null,
                            is_active: role?.is_active ?? true,
                            market_research_extra_access: role?.market_research_extra_access ?? false
                        };
                    });
                }
            } catch (authErr) {
                console.error("Erro ao buscar e-mails do Auth:", authErr);
                // Mantém accounts originais se falhar a busca do auth
            }

            return res.json({
                accounts: accountsWithAuthEmail
            });

        } catch (error: unknown) {
            console.error("Erro ao buscar contas ML:", error);
            return res.status(500).json({ error: "Erro ao buscar contas vinculadas" });
        }
    }
}
