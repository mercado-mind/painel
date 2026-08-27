import dotenv from "dotenv";
import { Worker } from "bullmq";
import { redisConnection } from "./config/redis";
import { getClientQueue, getPerformanceBatchQueue, getPricingQueue, getPricingImportQueue, getListingSyncQueue } from "./queues/robotQueue";
import { MLRobotService } from "./services/mlRobotService";
import { MLPriceService } from "./services/mlPriceService";
import { PricingImportService } from "./services/pricingImportService";
import { MLListingSyncService } from "./services/mlListingSyncService";
import { logSystemEvent } from "./utils/logger";

dotenv.config();

async function runWorker() {
    const workerType = process.env.WORKER_TYPE || "all"; // "pricing", "robot", "all"
    console.log(`[WORKER] Iniciando sistema de filas (Modo: ${workerType})...`);

    let clientWorker: Worker | undefined;
    let performanceWorker: Worker | undefined;
    let pricingWorker: Worker | undefined;
    let pricingImportWorker: Worker | undefined;
    let listingSyncWorker: Worker | undefined;

    if (workerType === "listing-sync" || workerType === "all") {
        listingSyncWorker = new Worker("listing-sync-queue", async (job: any) => {
            const { userId, ownerId, syncJobId } = job.data;
            console.log(`[WORKER] Processando sincronização de anúncios para ${ownerId}`);
            await MLListingSyncService.process(userId, ownerId, job.id, syncJobId);
        }, {
            connection: redisConnection,
            concurrency: 1,
            limiter: {
                max: 1,
                duration: 1000,
            }
        });

        listingSyncWorker.on("failed", async (job: any, err: any) => {
            console.error(`[WORKER] Falha na sincronização ${job?.id}:`, err.message);
            await MLListingSyncService.markFailed(job?.data?.ownerId, job?.id, err, job?.data?.syncJobId);
            await logSystemEvent("critical", `[LISTING_SYNC] Falha definitiva: ${job?.data?.ownerId}`, { job_id: job?.id }, err.message);
        });

        console.log("[WORKER] Fila de SINCRONIZAÇÃO DE ANÚNCIOS ativa.");
    }

    if (workerType === "robot" || workerType === "all") {
        clientWorker = new Worker("client-audit-queue", async (job: any) => {
            const { ownerId } = job.data;
            console.log(`[WORKER] Processando Auditoria Geral: ${ownerId}`);
            await MLRobotService.checkGeneralMetadata(ownerId);
        }, { connection: redisConnection, concurrency: 1 });

        performanceWorker = new Worker("performance-batch-queue", async (job: any) => {
            const { ownerId, itemIds } = job.data;
            console.log(`[WORKER] Processando Lote de Performance (${itemIds.length} itens) para ${ownerId}`);
            await MLRobotService.checkPerformanceBatch(ownerId, itemIds);
        }, { connection: redisConnection, concurrency: 1 });

        clientWorker.on("failed", async (job: any, err: any) => {
            console.error(`[WORKER] Falha no job de auditoria ${job?.id}:`, err.message);
            await logSystemEvent("critical", `[ROBOT] Falha definitiva na auditoria: ${job?.data?.ownerId}`, { job_id: job?.id }, err.message);
        });

        performanceWorker.on("failed", async (job: any, err: any) => {
            console.error(`[WORKER] Falha no job de performance ${job?.id}:`, err.message);
            await logSystemEvent("critical", `[ROBOT] Falha definitiva na performance: ${job?.data?.ownerId}`, { job_id: job?.id }, err.message);
        });

        console.log("[WORKER] Filas de ROBOT (Auditoria/Performance) ativas.");
    }

    if (workerType === "pricing" || workerType === "all") {
        pricingWorker = new Worker("pricing-batch-queue", async (job: any) => {
            const { ownerId, items, taxRate } = job.data;
            console.log(`[WORKER] Processando Lote de Precificacao (${items.length} itens) para ${ownerId}`);
            await MLPriceService.processRecalculateBatch(ownerId, items, taxRate);
        }, { connection: redisConnection, concurrency: 1 });

        pricingImportWorker = new Worker("pricing-import-queue", async (job: any) => {
            const { ownerId, items, importJobId, batchIndex } = job.data;
            console.log(`[WORKER] Processando Importacao de Planilha (${items.length} linhas) para ${ownerId} | Job ${importJobId} | Lote ${batchIndex}`);
            await PricingImportService.processImportBatch(job.data);
        }, { connection: redisConnection, concurrency: 1 });

        pricingWorker.on("failed", async (job: any, err: any) => {
            console.error(`[WORKER] Falha no job de precificacao ${job?.id}:`, err.message);
            await logSystemEvent("critical", `[PRICING] Falha definitiva no recalculo: ${job?.data?.ownerId}`, { job_id: job?.id }, err.message);
        });

        pricingImportWorker.on("failed", async (job: any, err: any) => {
            console.error(`[WORKER] Falha no job de importacao de precificacao ${job?.id}:`, err.message);
            try {
                if (job?.data?.importJobId) {
                    await PricingImportService.markBatchFailed(job.data.importJobId, job.data.batchIndex || 0, err.message);
                }
                await logSystemEvent("critical", `[PRICING_IMPORT] Falha definitiva na importacao: ${job?.data?.ownerId}`, { job_id: job?.id, import_job_id: job?.data?.importJobId }, err.message);
            } catch (handlerError: any) {
                console.error("[WORKER] Erro ao registrar falha do job de importacao:", handlerError?.message || handlerError);
            }
        });

        console.log("[WORKER] Filas de PRECIFICACAO e IMPORTACAO ativas.");
    }

    console.log("[WORKER] Workers aguardando tarefas no Redis.");

    let idleTimeout: NodeJS.Timeout;

    const resetIdleTimeout = () => {
        if (idleTimeout) clearTimeout(idleTimeout);
        idleTimeout = setTimeout(async () => {
            const clientJobs = clientWorker ? await getClientQueue().getWaitingCount() : 0;
            const perfJobs = performanceWorker ? await getPerformanceBatchQueue().getWaitingCount() : 0;
            const perfDelayedJobs = performanceWorker ? await getPerformanceBatchQueue().getDelayedCount() : 0;
            const pricingJobs = pricingWorker ? await getPricingQueue().getWaitingCount() : 0;
            const pricingImportJobs = pricingImportWorker ? await getPricingImportQueue().getWaitingCount() : 0;
            const listingSyncCounts = listingSyncWorker ? await Promise.all([
                getListingSyncQueue().getWaitingCount(),
                getListingSyncQueue().getActiveCount(),
                getListingSyncQueue().getDelayedCount(),
            ]) : [0, 0, 0];
            const listingSyncJobs = listingSyncCounts.reduce((total, count) => total + count, 0);

            if (clientJobs === 0 && perfJobs === 0 && perfDelayedJobs === 0 && pricingJobs === 0 && pricingImportJobs === 0 && listingSyncJobs === 0) {
                console.log("[WORKER] Filas vazias por 30s. Encerrando worker.");
                process.exit(0);
            } else {
                resetIdleTimeout();
            }
        }, 30000);
    };

    if (clientWorker) clientWorker.on("completed", () => resetIdleTimeout());
    if (performanceWorker) performanceWorker.on("completed", () => resetIdleTimeout());
    if (pricingWorker) pricingWorker.on("completed", () => resetIdleTimeout());
    if (pricingImportWorker) pricingImportWorker.on("completed", () => resetIdleTimeout());
    if (listingSyncWorker) listingSyncWorker.on("completed", () => resetIdleTimeout());

    resetIdleTimeout();
}

runWorker().catch(err => {
    console.error("[WORKER] Erro critico ao iniciar workers:", err);
    process.exit(1);
});
