import { Request, Response } from "express";
import { AuthenticatedRequest } from "../middlewares/authMiddleware";
import { supabase } from "../config/supabase";

export class MarketResearchController {

    /** Retorna somente as pesquisas ligadas às tarefas exibidas no painel. */
    async lookup(req: AuthenticatedRequest, res: Response) {
        try {
            const taskIds = [...new Set(
                (Array.isArray(req.body?.task_ids) ? req.body.task_ids : [])
                    .map((value: unknown) => String(value || "").trim())
                    .filter(Boolean)
            )].slice(0, 250);

            if (taskIds.length === 0) return res.json([]);

            const { data, error } = await supabase
                .from("market_research")
                .select("id, clickup_task_id, query, url, timestamp, specialist_review, research_data, market_research_links")
                .in("clickup_task_id", taskIds)
                .order("timestamp", { ascending: false });

            if (error) throw error;
            return res.json(data || []);
        } catch (error: any) {
            console.error("Erro ao buscar pesquisas por tarefas:", error);
            return res.status(500).json({ error: "Erro ao buscar pesquisas de mercado" });
        }
    }

    /**
     * GET /api/market-research
     * A tabela market_research NÃO possui coluna owner_id (schema confirmado).
     * As pesquisas são vinculadas por clickup_task_id.
     * O frontend já filtra as tarefas pela pasta/lista do cliente no ClickUp,
     * e então cruza com as pesquisas pelo clickup_task_id.
     * Portanto, retornamos todos os registros sem filtro.
     */
    async getAll(req: AuthenticatedRequest, res: Response) {
        try {
            const { data, error } = await supabase
                .from('market_research')
                .select('*')
                .order('timestamp', { ascending: false });

            if (error) {
                console.error("Erro Supabase ao buscar market_research:", error);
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
