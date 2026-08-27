import dotenv from "dotenv";
import { Worker } from "bullmq";
import { redisConnection } from "./config/redis";
import { getClientQueue, getPerformanceBatchQueue, getPricingQueue, getPricingImportQueue } from "./queues/robotQueue";
import { MLRobotService } from "./services/mlRobotService";
import { MLPriceService } from "./services/mlPriceService";
import { PricingImportService } from "./services/pricingImportService";
import { RobotRunService } from "./services/robotRunService";
import { logSystemEvent } from "./utils/logger";

dotenv.config();

async function runWorker() {
    const workerType = process.env.WORKER_TYPE || "all"; // "pricing", "robot", "all"
    const isRobotDailyRun = Boolean(process.env.ROBOT_RUN_SOURCE) && (workerType === "robot" || workerType === "all");
    console.log(`[WORKER] Iniciando sistema de filas (Modo: ${workerType})...`);

    let clientWorker: Worker | undefined;
    let performanceWorker: Worker | undefined;
    let pricingWorker: Worker | undefined;
    let pricingImportWorker: Worker | undefined;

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
    const heartbeatInterval = isRobotDailyRun
        ? setInterval(() => {
            RobotRunService.heartbeat().catch((error: any) => {
                console.error("[ROBOT-RUN] Falha ao atualizar heartbeat:", error.message);
            });
        }, 5 * 60 * 1000)
        : undefined;

    heartbeatInterval?.unref();

    const resetIdleTimeout = () => {
        if (idleTimeout) clearTimeout(idleTimeout);

        idleTimeout = setTimeout(async () => {
            try {
                const clientQueue = clientWorker ? getClientQueue() : undefined;
                const performanceQueue = performanceWorker ? getPerformanceBatchQueue() : undefined;
                const pricingQueue = pricingWorker ? getPricingQueue() : undefined;
                const pricingImportQueue = pricingImportWorker ? getPricingImportQueue() : undefined;

                const counts = await Promise.all([
                    clientQueue?.getWaitingCount() ?? 0,
                    clientQueue?.getActiveCount() ?? 0,
                    clientQueue?.getDelayedCount() ?? 0,
                    performanceQueue?.getWaitingCount() ?? 0,
                    performanceQueue?.getActiveCount() ?? 0,
                    performanceQueue?.getDelayedCount() ?? 0,
                    pricingQueue?.getWaitingCount() ?? 0,
                    pricingQueue?.getActiveCount() ?? 0,
                    pricingQueue?.getDelayedCount() ?? 0,
                    pricingImportQueue?.getWaitingCount() ?? 0,
                    pricingImportQueue?.getActiveCount() ?? 0,
                    pricingImportQueue?.getDelayedCount() ?? 0,
                ]);

                const pendingJobs = counts.reduce((total, count) => total + count, 0);

                if (pendingJobs === 0) {
                    if (heartbeatInterval) clearInterval(heartbeatInterval);
                    if (isRobotDailyRun) await RobotRunService.markCompleted();

                    console.log("[WORKER] Filas sem jobs aguardando, atrasados ou ativos por 30s. Encerrando worker.");
                    process.exit(0);
                }

                if (isRobotDailyRun) await RobotRunService.heartbeat();
                resetIdleTimeout();
            } catch (error: any) {
                if (heartbeatInterval) clearInterval(heartbeatInterval);
                if (isRobotDailyRun) await RobotRunService.markFailed(error);
                console.error("[WORKER] Erro ao verificar estado das filas:", error.message);
                process.exit(1);
            }
        }, 30000);
    };

    if (clientWorker) clientWorker.on("completed", () => resetIdleTimeout());
    if (performanceWorker) performanceWorker.on("completed", () => resetIdleTimeout());
    if (pricingWorker) pricingWorker.on("completed", () => resetIdleTimeout());
    if (pricingImportWorker) pricingImportWorker.on("completed", () => resetIdleTimeout());

    resetIdleTimeout();
}

runWorker().catch(async err => {
    console.error("[WORKER] Erro critico ao iniciar workers:", err);
    if (process.env.ROBOT_RUN_SOURCE) await RobotRunService.markFailed(err);
    process.exit(1);
});
