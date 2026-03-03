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

            let query = supabase
                .from('ml_tokens')
                // Selecionar todos os campos necessários em uma única chamada
                .select('id, owner_id, ml_user_id, ml_user_data, client_name, tax_rate, expires_at, created_at, data_inicio, data_conclusao, anuncios, pesquisa_mercado, list_id, plano, reunioes, format_contrat');

            // 2. Aplicar filtros baseados na role
            if (roleData && ['admin', 'funcionario'].includes(roleData.role)) {
                // Admin e funcionario veem tudo, sem filtro adicional
            } else if (roleData && roleData.role === 'cliente') {
                if (!roleData.linked_owner_id) {
                    return res.json({ accounts: [] });
                }
                query = query.eq('owner_id', roleData.linked_owner_id);
            } else {
                // Fallback para usuário comum ou sem role definida (ver apenas suas próprias contas)
                query = query.eq('owner_id', userId);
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
                    .eq('role', 'cliente');

                if (authUsers?.users && clientRoles) {
                    accountsWithAuthEmail = (accounts || []).map(acc => {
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
