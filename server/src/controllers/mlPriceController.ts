import { Response } from "express";
import { AuthenticatedRequest } from "../middlewares/authMiddleware";
import { MLPriceService } from "../services/mlPriceService";
import { getPricingQueue } from "../queues/robotQueue";
import { supabase } from "../config/supabase";
import { logSystemEvent } from "../utils/logger";
import axios from "axios";
import { PricingImportService } from "../services/pricingImportService";
import { executeOperationInline } from "../ml/orchestrator/operationExecutor";

export class MLPriceController {
    /**
     * GET /api/ml/price/:itemId
     * Busca o preço promocional de um único item
     * Params: itemId
     * Query: owner_id
     */
    async getItemPrice(req: AuthenticatedRequest, res: Response) {
        try {
            const userId = req.user!.id;
            const { itemId } = req.params;
            const { owner_id } = req.query;

            if (!owner_id || typeof owner_id !== 'string') {
                return res.status(400).json({
                    error: "owner_id é obrigatório"
                });
            }

            if (!itemId) {
                return res.status(400).json({
                    error: "itemId é obrigatório"
                });
            }

            

            const priceData = await MLPriceService.getItemPrice(userId, owner_id, itemId);

            return res.status(200).json(priceData);

        } catch (error: any) {
            console.error("[MLPriceController] Erro ao buscar preço:", error);
            return res.status(500).json({
                error: error.message || "Erro ao buscar preço do item"
            });
        }
    }

    /**
     * POST /api/ml/prices/batch
     * Busca preços de múltiplos itens em paralelo (OTIMIZADO)
     * Body: { owner_id: string, item_ids: string[] }
     */
    async getBatchPrices(req: AuthenticatedRequest, res: Response) {
        try {
            const userId = req.user!.id;
            const body = req.body as { owner_id: string; item_ids: string[] };
            const { owner_id, item_ids } = body;

            if (!owner_id) {
                return res.status(400).json({
                    error: "owner_id é obrigatório"
                });
            }

            if (!Array.isArray(item_ids) || item_ids.length === 0) {
                return res.status(400).json({
                    error: "item_ids deve ser um array não vazio"
                });
            }

            

            const prices = await MLPriceService.getMultipleItemPrices(userId, owner_id, item_ids);

            return res.status(200).json({
                prices,
                count: prices.length
            });

        } catch (error: any) {
            console.error("[MLPriceController] Erro ao buscar preços em lote:", error);
            return res.status(500).json({
                error: error.message || "Erro ao buscar preços dos itens"
            });
        }
    }

    /**
     * POST /api/ml/prices/bulk-process
     * Processa preificação em massa (substitui ml-process-bulk-pricing)
     * Body: { owner_id, items, id_type }
     */
    async processBulkPricing(req: AuthenticatedRequest, res: Response) {
        try {
            const userId = req.user!.id;
            const { owner_id, items, id_type, price_source } = req.body;

            if (!owner_id || !items || !Array.isArray(items)) {
                return res.status(400).json({ error: 'owner_id e items são obrigatórios' });
            }

            

            const results = await MLPriceService.processBulkPricing(userId, owner_id, items, id_type);

            return res.json({ success: true, results });

        } catch (error: any) {
            console.error("[MLPriceController] Erro no processamento em massa:", error);
            return res.status(500).json({ error: error.message || "Erro no processamento" });
        }
    }

    /**
     * POST /api/ml/prices/bulk-import
     * Agenda precificacao em massa via planilha em fila separada.
     * Body: { owner_id, items, id_type }
     */
    async createBulkPricingImport(req: AuthenticatedRequest, res: Response) {
        try {
            const userId = req.user!.id;
            const { owner_id, items, id_type, price_source } = req.body;

            if (!owner_id || !items || !Array.isArray(items)) {
                return res.status(400).json({ error: 'owner_id e items sao obrigatorios' });
            }

            if (id_type !== 'SKU' && id_type !== 'ITEM_ID') {
                return res.status(400).json({ error: 'id_type deve ser SKU ou ITEM_ID' });
            }

            const resolvedPriceSource = price_source === "ML" ? "ML" : "SHEET";
            const job = await PricingImportService.createImportJob(userId, owner_id, items, id_type, resolvedPriceSource);

            return res.status(202).json({
                success: true,
                message: "Importacao de precificacao iniciada em segundo plano.",
                ...job,
            });
        } catch (error: any) {
            console.error("[MLPriceController] Erro ao criar importacao em massa:", error);
            return res.status(500).json({ error: error.message || "Erro ao iniciar importacao" });
        }
    }

    /**
     * GET /api/ml/prices/bulk-import/:jobId
     * Consulta progresso e resultados da importacao por planilha.
     */
    async getBulkPricingImport(req: AuthenticatedRequest, res: Response) {
        try {
            const { jobId } = req.params;
            const { owner_id } = req.query;

            const job = await PricingImportService.getImportJob(
                jobId,
                typeof owner_id === "string" ? owner_id : undefined
            );

            return res.json({ success: true, job });
        } catch (error: any) {
            console.error("[MLPriceController] Erro ao consultar importacao:", error);
            return res.status(500).json({ error: error.message || "Erro ao consultar importacao" });
        }
    }

    /**
     * POST /api/ml/prices/calculate
     * Calcula a precificação individual de um item
     * Body: { owner_id, item_id, promotional_price, cost_price }
     */
    async calculatePricing(req: AuthenticatedRequest, res: Response) {
        try {
            const userId = req.user!.id;
            const { owner_id, item_id, promotional_price, cost_price, extra_cost } = req.body;

            if (!owner_id || !item_id || promotional_price === undefined || cost_price === undefined) {
                return res.status(400).json({ error: 'owner_id, item_id, promotional_price e cost_price são obrigatórios' });
            }

            

            const result = await executeOperationInline({
                type: 'PRICE_CALCULATE',
                input: {
                    items: 1,
                    hasPromotion: Number(promotional_price) > 0,
                },
                work: () => MLPriceService.calculatePricing(
                    userId,
                    owner_id,
                    item_id,
                    parseFloat(promotional_price),
                    parseFloat(cost_price),
                    parseFloat(extra_cost || 0)
                ),
            });

            return res.json(result);

        } catch (error: any) {
            console.error("[MLPriceController] Erro ao calcular preço:", error);
            return res.status(500).json({ error: error.message || "Erro no cálculo de precificação" });
        }
    }

    /**
     * POST /api/ml/prices/recalculate-all
     * Recalcula todos os itens de um owner (usado após mudar alíquota)
     * Body: { owner_id, tax_rate }
     */
    async recalculateAll(req: AuthenticatedRequest, res: Response) {
        try {
            const { owner_id, tax_rate } = req.body;

            if (!owner_id) {
                return res.status(400).json({ error: 'owner_id é obrigatório' });
            }

            const parsedTaxRate = parseFloat(tax_rate);

            // 1. Buscar todos os itens que precisam ser recalculados
            const { data: items, error: fetchError } = await supabase
                .from('item_pricing')
                .select('item_id, final_price, cost_price, extra_cost')
                .eq('owner_id', owner_id);

            if (fetchError) throw fetchError;

            if (!items || items.length === 0) {
                return res.json({ success: true, message: "Nenhum item encontrado para recalcular.", count: 0 });
            }

            // 2. Enfileirar em lotes de 10 para processamento em segundo plano
            const batchSize = 10;
            const totalItems = items.length;
            const queue = getPricingQueue();

            console.log(`[MLPriceController] Enfileirando ${totalItems} itens em ${Math.ceil(totalItems / batchSize)} lotes para ${owner_id}`);

            for (let i = 0; i < items.length; i += batchSize) {
                const batch = items.slice(i, i + batchSize);
                await queue.add(`pricing-batch-${owner_id}-${i}`, {
                    ownerId: owner_id,
                    items: batch,
                    taxRate: parsedTaxRate
                });
            }

            // 3. Tentar disparar o GitHub Action para processar IMEDIATAMENTE
            try {
                const githubToken = process.env.GITHUB_TOKEN;
                const githubRepo = process.env.GITHUB_REPO; // Formato: dono/repositorio

                if (githubToken && githubRepo) {
                    console.log(`[MLPriceController] 📡 Disparando GitHub Action para ${githubRepo}...`);
                    await axios.post(
                        `https://api.github.com/repos/${githubRepo}/dispatches`,
                        { event_type: 'recalculate_prices' },
                        {
                            headers: {
                                'Authorization': `Bearer ${githubToken}`,
                                'Accept': 'application/vnd.github.v3+json'
                            }
                        }
                    );
                    console.log(`[MLPriceController] ✅ GitHub Action disparado com sucesso.`);
                    await logSystemEvent('info', `GitHub Action de recalculo disparado`, { ownerId: owner_id, repo: githubRepo });
                } else {
                    console.warn(`[MLPriceController] ⚠️ GITHUB_TOKEN ou GITHUB_REPO não configurados. O recalculo ficará na fila até o próximo ciclo.`);
                    await logSystemEvent('warn', `GitHub Action não disparado: falta de configuração`, { ownerId: owner_id });
                }
            } catch (ghError: any) {
                console.error(`[MLPriceController] ❌ Erro ao disparar GitHub Action:`, ghError.response?.data || ghError.message);
                await logSystemEvent('error', `Falha ao disparar GitHub Action`, { ownerId: owner_id, error: ghError.message });
            }

            return res.json({ 
                success: true, 
                message: `Processo de recalculo de ${totalItems} itens iniciado em segundo plano.`,
                total_items: totalItems,
                total_batches: Math.ceil(totalItems / batchSize)
            });

        } catch (error: any) {
            console.error("[MLPriceController] Erro ao agendar recalculo total:", error);
            return res.status(500).json({ error: error.message || "Erro ao agendar recalculo total" });
        }
    }
}
