import { Response } from "express";
import { AuthenticatedRequest } from "../middlewares/authMiddleware";
import { supabase } from "../config/supabase";
import { MLTokenService } from "../services/mlTokenService";
import { MLApiClient } from "../services/mlApiClient";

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
                    .select('owner_id, ml_user_id, ml_user_data, client_name, tax_rate, health_threshold, experience_threshold, low_stock_threshold, is_robot_active, list_id, whatsapp_group_jid, whatsapp_group_name, anuncios, pesquisa_mercado, reunioes, plano, format_contrat, data_inicio, data_conclusao');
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
                    .select('owner_id, ml_user_id, ml_user_data, client_name, tax_rate, health_threshold, experience_threshold, low_stock_threshold, is_robot_active, list_id, whatsapp_group_jid, whatsapp_group_name, anuncios, pesquisa_mercado, reunioes, plano, format_contrat, data_inicio, data_conclusao, refresh_fail_count')
                    .in('owner_id', clientIds);
            } else if (roleData && (roleData.role === 'cliente' || roleData.role === 'cliente_saas' || roleData.role === 'cliente_white_label')) {
                // Ao ser cliente, vê sua própria conta
                // White Label clients always see their own tokens (owner_id === userId)
                // Regular clients see linked account (gestor) or their own
                const ownerId = (roleData.role === 'cliente_white_label') ? userId : (roleData.linked_owner_id || userId);
                
                query = supabase
                    .from('ml_tokens')
                    .select('owner_id, ml_user_id, ml_user_data, client_name, tax_rate, health_threshold, experience_threshold, low_stock_threshold, is_robot_active, list_id, whatsapp_group_jid, whatsapp_group_name, anuncios, pesquisa_mercado, reunioes, plano, format_contrat, data_inicio, data_conclusao, refresh_fail_count')
                    .eq('owner_id', ownerId);
            } else {
                // Fallback: carregar pela própria ID
                query = supabase
                    .from('ml_tokens')
                    .select('owner_id, ml_user_id, ml_user_data, client_name, tax_rate, health_threshold, experience_threshold, low_stock_threshold, is_robot_active, list_id, whatsapp_group_jid, whatsapp_group_name, anuncios, pesquisa_mercado, reunioes, plano, format_contrat, data_inicio, data_conclusao, refresh_fail_count')
                    .eq('owner_id', userId);
            }

            const { data: accounts, error } = await query;

            if (error) {
                console.error("Erro Supabase:", error);
                throw new Error("Falha ao consultar banco de dados");
            }

            

            const isStaff = roleData && ['admin', 'funcionario', 'aluno_white_label'].includes(roleData.role);

            // 3. Buscar informações adicionais de roles (apenas para staff)
            const { data: clientRoles } = await supabase
                .from('user_roles')
                .select('user_id, linked_owner_id, is_active, market_research_extra_access, role')
                .in('role', ['cliente', 'cliente_saas', 'cliente_white_label']);

            // Buscar emails via admin somente quando temos permissão (staff)
            let authUsers: any = null;
            if (isStaff) {
                const { data } = await supabase.auth.admin.listUsers({ perPage: 1000 });
                authUsers = data;
            }

            const finalAccounts = (accounts || []).map((acc: any) => {
                const roleInfo = clientRoles?.find(r => r.user_id === acc.owner_id || r.linked_owner_id === acc.owner_id);
                const authUser = (roleInfo && authUsers?.users) ? (authUsers.users as any[]).find((u: any) => u.id === roleInfo.user_id) : null;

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
                    is_active: roleInfo?.is_active ?? true,
                    market_research_extra_access: roleInfo?.market_research_extra_access ?? false,
                    role: roleInfo?.role || 'cliente',
                    health_threshold: acc.health_threshold,
                    experience_threshold: acc.experience_threshold,
                    low_stock_threshold: acc.low_stock_threshold,
                    is_robot_active: acc.is_robot_active,
                    list_id: acc.list_id,
                    whatsapp_group_jid: isStaff ? acc.whatsapp_group_jid ?? null : undefined,
                    whatsapp_group_name: isStaff ? acc.whatsapp_group_name ?? null : undefined,
                    anuncios: acc.anuncios,
                    pesquisa_mercado: acc.pesquisa_mercado,
                    reunioes: acc.reunioes,
                    plano: acc.plano,
                    format_contrat: acc.format_contrat,
                    data_inicio: acc.data_inicio,
                    data_conclusao: acc.data_conclusao,
                    refresh_fail_count: acc.refresh_fail_count || 0
                };
            });

            return res.json({
                accounts: finalAccounts
            });

        } catch (error: any) {
            console.error("[MLAccounts] Erro ao buscar contas ML:", {
                message: error?.message,
                code: error?.code,
                details: error?.details,
                hint: error?.hint,
                stack: error?.stack
            });
            return res.status(500).json({ error: "Erro ao buscar contas vinculadas", details: error?.message });
        }
    }

    /**
     * POST /api/ml/disconnect
     * Remove todos os dados vinculados a uma conta ML (tokens, listings, health, pricing, alerts).
     * Apenas admin/funcionario podem desconectar qualquer conta; cliente só pode desconectar a própria.
     */
    async disconnectAccount(req: AuthenticatedRequest, res: Response) {
        try {
            const userId = req.user!.id;
            const { owner_id } = req.body;

            if (!owner_id) {
                return res.status(400).json({ error: "owner_id é obrigatório" });
            }

            // Verificar role do usuário
            const { data: roleData } = await supabase
                .from('user_roles')
                .select('role')
                .eq('user_id', userId)
                .single();

            const isAdminOrFuncionario = roleData && ['admin', 'funcionario'].includes(roleData.role);

            // Clientes só podem desconectar a própria conta
            if (!isAdminOrFuncionario && owner_id !== userId) {
                return res.status(403).json({ error: "Sem permissão para desconectar esta conta" });
            }

            console.log(`[Disconnect] Limpando conexão ML da conta ${owner_id} (solicitado por ${userId})`);

            // Desconectar = limpar SÓ a conexão com o Mercado Livre, PRESERVANDO o cadastro.
            // A linha de ml_tokens guarda o cadastro do cliente (client_name, plano, list_id,
            // tax_rate, limiares, metas, grupo de WhatsApp), então NÃO apagamos a linha —
            // apenas zeramos os campos da conexão ML. Como a linha permanece, não há violação
            // de FK, e contracts/client_links/client_onboarding_links ficam intactos.
            const tokenUpdate = await supabase.from('ml_tokens').update({
                access_token: null,
                refresh_token: null,
                expires_at: null,
                ml_user_id: null,
                ml_user_data: null,
                refresh_fail_count: 0,
                sync_status: 'idle',
                sync_progress: 0,
                updated_at: new Date().toISOString(),
            }).eq('owner_id', owner_id);

            if (tokenUpdate.error) {
                console.error("[Disconnect] Erro ao limpar conexão em ml_tokens:", tokenUpdate.error);
                return res.status(500).json({ error: "Erro ao desconectar conta. Tente novamente." });
            }

            // Limpar dados DERIVADOS do ML (anúncios, saúde, precificação, alertas).
            // Não são cadastro — são puxados da conta ML e serão repostos no próximo sync
            // após a reconexão. Erros aqui são logados, mas não impedem a desconexão.
            const [listingsRes, healthRes, pricingRes, alertsRes, syncJobsRes] = await Promise.all([
                supabase.from('ml_listings').delete().eq('owner_id', owner_id),
                supabase.from('ml_item_health_cache').delete().eq('owner_id', owner_id),
                supabase.from('item_pricing').delete().eq('owner_id', owner_id),
                supabase.from('ml_robot_alerts').delete().eq('owner_id', owner_id),
                // Encerra jobs de sync pendentes/rodando: sem isso, a view continua
                // mostrando "Sincronização em Curso" (job queued/processing) e um job
                // zumbi re-marca "syncing 5%" mesmo após a desconexão.
                supabase.from('ml_listing_sync_jobs')
                    .update({ status: 'failed', error_message: 'Conta desconectada pelo usuário', updated_at: new Date().toISOString() })
                    .eq('owner_id', owner_id)
                    .in('status', ['queued', 'processing']),
            ]);
            if (listingsRes.error) console.error("[Disconnect] Erro ao limpar ml_listings:", listingsRes.error);
            if (healthRes.error) console.error("[Disconnect] Erro ao limpar ml_item_health_cache:", healthRes.error);
            if (pricingRes.error) console.error("[Disconnect] Erro ao limpar item_pricing:", pricingRes.error);
            if (alertsRes.error) console.error("[Disconnect] Erro ao limpar ml_robot_alerts:", alertsRes.error);
            if (syncJobsRes.error) console.error("[Disconnect] Erro ao encerrar jobs de sync:", syncJobsRes.error);

            console.log(`[Disconnect] Conexão ML da conta ${owner_id} removida (cadastro preservado).`);
            return res.json({ success: true, message: "Conta do Mercado Livre desconectada. O cadastro do cliente foi preservado." });

        } catch (error: unknown) {
            console.error("Erro ao desconectar conta ML:", error);
            return res.status(500).json({ error: "Erro interno ao desconectar conta" });
        }
    }

    /**
     * GET /api/ml/accounts/:owner_id/shipping-modes
     * Consulta os modos de envio disponíveis para uma conta ML.
     */
    async getShippingModes(req: AuthenticatedRequest, res: Response) {
        try {
            const { owner_id } = req.params;
            const userId = req.user!.id;

            if (!owner_id) {
                return res.status(400).json({ error: "owner_id é obrigatório" });
            }

            // Validar acesso (simplificado: admin ou o próprio dono)
            // Para criação de anúncio, o usuário logado precisa ter acesso a este owner_id
            const { accessToken, mlUserId } = await MLTokenService.getValidAccessToken(userId, owner_id);

            const response = await MLApiClient.get(`https://api.mercadolibre.com/flex/sites/MLB/users/${mlUserId}/subscriptions/v1`, {
                headers: { Authorization: `Bearer ${accessToken}` }
            }).catch(err => {
                if (err.response?.status === 404) {
                    return { data: { status: 'not_found', mode: 'FLEX' } };
                }
                throw err;
            });

            const data = Array.isArray(response.data) ? response.data[0] : response.data;

            return res.json({
                mode: data?.mode || 'FLEX',
                status: data?.status || 'not_found'
            });

        } catch (error: any) {
            console.error("[ShippingModes] Erro ao buscar modos de envio:", error?.response?.data || error?.message);
            return res.status(500).json({ error: "Falha ao consultar modos de envio do Mercado Livre" });
        }
    }
}
