import axios from "axios";
import { supabase } from "../config/supabase";
import { getPricingImportQueue } from "../queues/robotQueue";
import { MLPriceService } from "./mlPriceService";

type IdentifierType = "SKU" | "ITEM_ID";
type ImportStatus = "queued" | "processing" | "completed" | "completed_with_errors" | "failed";
type PriceSource = "SHEET" | "ML";

interface PricingImportItem {
    id: string;
    final_price?: number;
    cost_price: number;
    extra_cost?: number;
    row_number?: number;
    price_source?: PriceSource;
}

interface PricingImportResult {
    id: string;
    row_number?: number;
    success: boolean;
    item_ids?: string[];
    processed_count?: number;
    error?: string;
    not_found?: boolean;
    price_source?: PriceSource;
    prices_by_item?: Record<string, number>;
    errors?: any[];
}

export class PricingImportService {
    private static readonly batchSize = 10;

    static async createImportJob(userId: string, ownerId: string, items: PricingImportItem[], idType: IdentifierType, priceSource: PriceSource = "SHEET") {
        const normalizedItems = items
            .map((item, index) => ({
                ...item,
                id: String(item.id || "").trim(),
                final_price: item.final_price === undefined || item.final_price === null ? undefined : Number(item.final_price),
                cost_price: Number(item.cost_price),
                extra_cost: Number(item.extra_cost || 0),
                row_number: item.row_number || index + 2,
                price_source: item.price_source || priceSource,
            }))
            .filter(item =>
                item.id &&
                Number.isFinite(item.cost_price) &&
                item.cost_price >= 0 &&
                (
                    item.price_source === "ML" ||
                    (Number.isFinite(item.final_price) && Number(item.final_price) > 0)
                )
            );

        if (normalizedItems.length === 0) {
            throw new Error("Nenhum item valido encontrado para importar.");
        }

        const totalBatches = Math.ceil(normalizedItems.length / this.batchSize);
        const { data: job, error } = await supabase
            .from("pricing_import_jobs")
            .insert({
                owner_id: ownerId,
                user_id: userId,
                id_type: idType,
                price_source: priceSource,
                status: "queued",
                total_rows: items.length,
                valid_rows: normalizedItems.length,
                total_batches: totalBatches,
                completed_batches: 0,
                processed_rows: 0,
                successful_identifiers: 0,
                not_found_count: 0,
                error_count: 0,
                filled_items_count: 0,
                results: [],
                summary: {
                    message: "Importacao criada e aguardando processamento.",
                    price_source: priceSource,
                },
            })
            .select("*")
            .single();

        if (error) {
            throw error;
        }

        const queue = getPricingImportQueue();
        for (let i = 0; i < normalizedItems.length; i += this.batchSize) {
            const batch = normalizedItems.slice(i, i + this.batchSize);
            const batchIndex = Math.floor(i / this.batchSize) + 1;
            await queue.add(`pricing-import-${job.id}-${batchIndex}`, {
                importJobId: job.id,
                ownerId,
                userId,
                idType,
                priceSource,
                batchIndex,
                items: batch,
            });
        }

        const dispatchResult = await this.dispatchPricingWorker();
        if (!dispatchResult.success) {
            await this.markJobFailed(job.id, dispatchResult.error || "Nao foi possivel iniciar o worker de importacao.");
        }

        return {
            job_id: job.id,
            status: dispatchResult.success ? job.status : "failed",
            total_rows: items.length,
            valid_rows: normalizedItems.length,
            total_batches: totalBatches,
            batch_size: this.batchSize,
            price_source: priceSource,
            error: dispatchResult.success ? undefined : dispatchResult.error,
        };
    }

    static async getImportJob(jobId: string, ownerId?: string) {
        let query = supabase
            .from("pricing_import_jobs")
            .select("*")
            .eq("id", jobId);

        if (ownerId) {
            query = query.eq("owner_id", ownerId);
        }

        const { data, error } = await query.maybeSingle();
        if (error) throw error;
        if (!data) throw new Error("Importacao nao encontrada.");

        if ((data.status === "queued" || data.status === "processing") && data.updated_at) {
            const updatedAt = new Date(data.updated_at).getTime();
            const isStale = Date.now() - updatedAt > 90 * 60 * 1000;
            if (isStale) {
                await this.markJobFailed(jobId, "Processamento sem atualizacao por mais de 90 minutos. Verifique o worker/GitHub Actions.");
                return this.getImportJob(jobId, ownerId);
            }
        }

        return data;
    }

    static async processImportBatch(payload: {
        importJobId: string;
        ownerId: string;
        userId: string;
        idType: IdentifierType;
        priceSource?: PriceSource;
        batchIndex: number;
        items: PricingImportItem[];
    }) {
        const { importJobId, ownerId, userId, idType, batchIndex, items } = payload;

        const currentJob = await this.getJobById(importJobId);
        if (!currentJob || currentJob.status === "failed") {
            console.warn(`[PricingImport] Job ${importJobId} nao encontrado ou ja falhou. Lote ${batchIndex} ignorado.`);
            return;
        }

        await supabase
            .from("pricing_import_jobs")
            .update({
                status: "processing",
                updated_at: new Date().toISOString(),
            })
            .eq("id", importJobId)
            .in("status", ["queued", "processing"]);

        const batchResults: PricingImportResult[] = [];

        for (let idx = 0; idx < items.length; idx++) {
            const item = items[idx];
            await this.touchJob(importJobId, {
                message: `Processando lote ${batchIndex}, item ${idx + 1}/${items.length}.`,
                batch_index: batchIndex,
                batch_item_index: idx + 1,
                batch_item_count: items.length,
                current_identifier: item.id,
                price_source: item.price_source || payload.priceSource || "SHEET",
            });

            try {
                const result = await MLPriceService.processBulkPricing(userId, ownerId, [item], idType);
                const first = result[0] || {};
                batchResults.push({
                    id: item.id,
                    row_number: item.row_number,
                    success: !!first.success,
                    item_ids: first.item_ids || [],
                    processed_count: Number(first.processed_count || 0),
                    error: first.error,
                    not_found: !!first.error?.toLowerCase?.().includes("not found"),
                    price_source: first.price_source || item.price_source || payload.priceSource || "SHEET",
                    prices_by_item: first.prices_by_item || {},
                    errors: first.errors || [],
                });
            } catch (error: any) {
                batchResults.push({
                    id: item.id,
                    row_number: item.row_number,
                    success: false,
                    processed_count: 0,
                    error: error.message || "Erro ao processar item.",
                    price_source: item.price_source || payload.priceSource || "SHEET",
                });
            }
        }

        await this.mergeBatchResults(importJobId, batchIndex, batchResults);
    }

    static async markBatchFailed(importJobId: string, batchIndex: number, errorMessage: string) {
        await this.mergeBatchResults(importJobId, batchIndex, [{
            id: `batch-${batchIndex}`,
            success: false,
            processed_count: 0,
            error: errorMessage,
        }]);
    }

    static async markJobFailed(importJobId: string, errorMessage: string) {
        const current = await this.getJobById(importJobId);
        const previousSummary = current?.summary && typeof current.summary === "object" ? current.summary : {};

        const { error } = await supabase
            .from("pricing_import_jobs")
            .update({
                status: "failed",
                summary: {
                    ...previousSummary,
                    message: errorMessage,
                    error: errorMessage,
                },
                updated_at: new Date().toISOString(),
                completed_at: new Date().toISOString(),
            })
            .eq("id", importJobId);

        if (error) {
            console.error(`[PricingImport] Erro ao marcar job ${importJobId} como failed:`, error.message);
        }
    }

    private static async touchJob(importJobId: string, summaryPatch: Record<string, any> = {}) {
        const current = await this.getJobById(importJobId);
        if (!current || current.status === "failed") return;

        const previousSummary = current.summary && typeof current.summary === "object" ? current.summary : {};

        const { error } = await supabase
            .from("pricing_import_jobs")
            .update({
                status: "processing",
                summary: {
                    ...previousSummary,
                    ...summaryPatch,
                },
                updated_at: new Date().toISOString(),
            })
            .eq("id", importJobId)
            .in("status", ["queued", "processing"]);

        if (error) {
            console.error(`[PricingImport] Erro ao atualizar heartbeat do job ${importJobId}:`, error.message);
        }
    }

    private static async mergeBatchResults(importJobId: string, batchIndex: number, batchResults: PricingImportResult[]) {
        const current = await this.getJobById(importJobId);

        if (!current) {
            console.error(`[PricingImport] Job ${importJobId} nao encontrado ao salvar resultado do lote ${batchIndex}.`);
            return;
        }

        if (current.status === "failed") {
            console.warn(`[PricingImport] Job ${importJobId} ja esta failed. Resultado do lote ${batchIndex} ignorado.`);
            return;
        }

        const previousResults = Array.isArray(current.results) ? current.results : [];
        const nextResults = [
            ...previousResults.filter((r: any) => r.batch_index !== batchIndex),
            ...batchResults.map(result => ({ ...result, batch_index: batchIndex })),
        ];

        const completedBatchIndexes = new Set(nextResults.map((result: any) => result.batch_index));
        const completedBatches = completedBatchIndexes.size;
        const processedRows = nextResults.filter((result: any) => !String(result.id).startsWith("batch-")).length;
        const successfulIdentifiers = nextResults.filter((result: any) => result.success).length;
        const notFoundCount = nextResults.filter((result: any) => result.not_found).length;
        const errorCount = nextResults.filter((result: any) => !result.success && !result.not_found).length;
        const filledItemsCount = nextResults.reduce((sum: number, result: any) => sum + Number(result.processed_count || 0), 0);

        const isDone = completedBatches >= Number(current.total_batches || 0);
        const status: ImportStatus = isDone
            ? (errorCount > 0 || notFoundCount > 0 ? "completed_with_errors" : "completed")
            : "processing";

        const summary = {
            total_rows: current.total_rows,
            valid_rows: current.valid_rows,
            total_batches: current.total_batches,
            completed_batches: completedBatches,
            processed_rows: processedRows,
            successful_identifiers: successfulIdentifiers,
            not_found_count: notFoundCount,
            error_count: errorCount,
            filled_items_count: filledItemsCount,
            message: isDone ? "Importacao finalizada." : "Importacao em processamento.",
        };

        const { error: updateError } = await supabase
            .from("pricing_import_jobs")
            .update({
                status,
                completed_batches: completedBatches,
                processed_rows: processedRows,
                successful_identifiers: successfulIdentifiers,
                not_found_count: notFoundCount,
                error_count: errorCount,
                filled_items_count: filledItemsCount,
                results: nextResults,
                summary,
                updated_at: new Date().toISOString(),
                completed_at: isDone ? new Date().toISOString() : null,
            })
            .eq("id", importJobId);

        if (updateError) throw updateError;
    }

    private static async getJobById(importJobId: string) {
        const { data, error } = await supabase
            .from("pricing_import_jobs")
            .select("*")
            .eq("id", importJobId)
            .limit(1);

        if (error) throw error;
        return Array.isArray(data) && data.length > 0 ? data[0] : null;
    }

    private static async dispatchPricingWorker(): Promise<{ success: boolean; error?: string }> {
        const githubToken = process.env.GITHUB_TOKEN;
        const githubRepo = process.env.GITHUB_REPO;

        if (!githubToken || !githubRepo) {
            const message = "GITHUB_TOKEN ou GITHUB_REPO nao configurados. Nao foi possivel iniciar o worker.";
            console.warn(`[PricingImport] ${message}`);
            return { success: false, error: message };
        }

        try {
            await axios.post(
                `https://api.github.com/repos/${githubRepo}/dispatches`,
                { event_type: "recalculate_prices" },
                {
                    headers: {
                        Authorization: `Bearer ${githubToken}`,
                        Accept: "application/vnd.github.v3+json",
                    },
                }
            );
            console.log("[PricingImport] Worker de precificacao disparado via GitHub Action.");
            return { success: true };
        } catch (error: any) {
            const message = error.response?.data?.message || error.message || "Erro ao disparar GitHub Action.";
            console.error("[PricingImport] Erro ao disparar GitHub Action:", error.response?.data || error.message);
            return { success: false, error: message };
        }
    }
}
