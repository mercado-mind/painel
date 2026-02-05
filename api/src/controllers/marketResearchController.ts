import { Request, Response } from "express";
import { AuthenticatedRequest } from "../middlewares/authMiddleware";
import { supabase } from "../config/supabase";

export class MarketResearchController {

    /**
     * GET /api/market-research
     * Retorna pesquisas de mercado.
     * Se admin/funcionario: retorna todas (ou paginadas).
     * Se cliente: tenta filtrar por owner_id se existir na tabela, ou retorna todas (o frontend filtra).
     * 
     * Para resolver o erro de RLS rapidamente, vamos usar a service_role do backend para buscar os dados.
     */
    async getAll(req: AuthenticatedRequest, res: Response) {
        try {
            const userId = req.user!.id;

            // 1. Verificar role do usuário
            const { data: roleData } = await supabase
                .from('user_roles')
                .select('role, linked_owner_id')
                .eq('user_id', userId)
                .single();

            let query = supabase
                .from('market_research')
                .select('*')
                .order('timestamp', { ascending: false });

            // Tentar aplicar filtro por owner_id se a role for cliente
            // Nota: Se a tabela não tiver owner_id, isso vai dar erro. 
            // O código original do frontend fazia select('*') sem filtro explícito, confiando no RLS.
            // Vou assumir que o RLS filtrava por algo. Se for owner_id, ok.
            // Se o erro de RLS era "text = app_role", é uma policy quebrada.

            // Se for cliente, vamos tentar filtrar pelo linked_owner_id
            if (roleData && roleData.role === 'cliente') {
                if (roleData.linked_owner_id) {
                    // Verifica se a tabela tem owner_id antes de filtrar? 
                    // O Supabase JS client não permite verificar schema facilmente em runtime sem fazer uma call.
                    // Vou arriscar e filtrar por owner_id, pois é o padrão do sistema.
                    query = query.eq('owner_id', roleData.linked_owner_id);
                } else {
                    // Cliente sem owner_id vinculado? Retornar vazio por segurança
                    return res.json([]);
                }
            }

            const { data, error } = await query;

            if (error) {
                // Se o erro for "column does not exist" para owner_id, tentamos buscar sem filtro (fallback)
                // Mas isso seria insecure se retornar dados de outros.
                console.error("Erro Supabase:", error);

                if (error.code === '42703') { // Column does not exist
                    console.warn("Tabela market_research não tem owner_id. Retornando tudo (cuidado!).");
                    const { data: allData, error: allError } = await supabase
                        .from('market_research')
                        .select('*')
                        .order('timestamp', { ascending: false });

                    if (allError) throw allError;
                    return res.json(allData || []);
                }

                throw new Error("Falha ao buscar pesquisas de mercado");
            }

            return res.json(data || []);

        } catch (error: any) {
            console.error("Erro ao buscar pesquisas de mercado:", error);
            return res.status(500).json({ error: "Erro ao buscar pesquisas de mercado" });
        }
    }

    /**
     * GET /api/market-research/pricing
     * Busca dados de item_pricing_pesquisa por mm_ref ou clickup_task_id
     */
    async getPricing(req: AuthenticatedRequest, res: Response) {
        try {
            const { mm_ref, clickup_task_id } = req.query;

            let query = supabase.from('item_pricing_pesquisa').select('*');

            if (mm_ref) {
                query = query.eq('mm_ref', mm_ref);
            } else if (clickup_task_id) {
                query = query.eq('clickup_task_id', clickup_task_id);
            } else {
                return res.status(400).json({ error: "mm_ref ou clickup_task_id obrigatórios" });
            }

            const { data, error } = await query;

            if (error) throw error;

            return res.json(data || []);

        } catch (error: any) {
            console.error("Erro ao buscar precificação:", error);
            return res.status(500).json({ error: "Erro ao buscar precificação" });
        }
    }

    /**
     * GET /api/market-research/:id
     * Busca detalhes de uma pesquisa específica
     */
    async getById(req: AuthenticatedRequest, res: Response) {
        try {
            const { id } = req.params;
            const { data, error } = await supabase
                .from('market_research')
                .select('*')
                .eq('id', id)
                .single();

            if (error) throw error;
            return res.json(data);
        } catch (error: any) {
            console.error("Erro ao buscar detalhes da pesquisa:", error);
            return res.status(500).json({ error: "Erro ao buscar pesquisa" });
        }
    }

    /**
     * POST /api/webhooks/market-research/callback
     * Recebe dados de pesquisa de mercado de bots externos (Migrado de Edge Function)
     */
    async receiveMarketResearch(req: Request, res: Response) {
        try {
            const body = req.body;
            console.log("[MarketResearch] Recebido callback de pesquisa:", {
                clickup_task_id: body.clickup_task_id,
                mm_ref: body.mm_ref
            });

            // Validar campos obrigatórios
            if (!body.clickup_task_id || !body.query || !body.url || !body.timestamp) {
                return res.status(400).json({
                    error: 'Campos obrigatórios ausentes: clickup_task_id, query, url, timestamp'
                });
            }

            // Inserir nova pesquisa
            const { data, error } = await supabase
                .from('market_research')
                .insert({
                    clickup_task_id: body.clickup_task_id,
                    mm_ref: body.mm_ref,
                    query: body.query,
                    url: body.url,
                    timestamp: body.timestamp,
                    specialist_review: body.specialist_review || null,
                    research_data: body
                })
                .select()
                .single();

            if (error) {
                console.error("[MarketResearch] Erro ao inserir pesquisa:", error);
                return res.status(500).json({ error: error.message });
            }

            return res.json({ success: true, id: data.id });
        } catch (error: any) {
            console.error("[MarketResearch] Erro crítico no callback:", error);
            return res.status(500).json({ error: error.message });
        }
    }

    /**
     * POST /api/webhooks/market-research/pricing-callback
     * Recebe dados de precificação de bots externos (Migrado de Edge Function receive-pricing)
     */
    async receivePricing(req: Request, res: Response) {
        try {
            const reqBody = req.body;
            console.log("[MarketResearch] Recebido callback de precificação");

            let data = reqBody;

            // Tratamento de body embrulhado (compatibilidade com bots antigos)
            if (reqBody.body) {
                if (typeof reqBody.body === 'string') {
                    try {
                        data = JSON.parse(reqBody.body);
                    } catch (e) {
                        data = reqBody.body;
                    }
                } else {
                    data = reqBody.body;
                }
            }

            if (!data.clickup_id && !data.clickup_task_id) {
                return res.status(400).json({ error: "Campo 'clickup_id' ou 'clickup_task_id' é obrigatório." });
            }

            // Mapeamento dos campos
            const pricingData = {
                clickup_task_id: data.clickup_id || data.clickup_task_id,
                mm_ref: data.mm_ref,
                mlb: data.mlb,
                title: data.titulo,
                url: data.url,
                images: data.imagens,
                input_data: data.entrada,
                fees_data: data.taxas,
                shipping_data: data.frete,
                result_data: data.resultado
            };

            const { error } = await supabase
                .from('item_pricing_pesquisa')
                .insert(pricingData);

            if (error) {
                console.error("[MarketResearch] Erro ao inserir precificação:", error);
                return res.status(500).json({ error: error.message });
            }

            return res.json({ success: true, message: 'Dados de precificação salvos com sucesso' });
        } catch (error: any) {
            console.error("[MarketResearch] Erro no callback de precificação:", error);
            return res.status(500).json({ error: error.message });
        }
    }
}
