import dotenv from "dotenv";
import { Worker } from "bullmq";
import { redisConnection } from "./config/redis";
import { getClientQueue, getPerformanceBatchQueue, getPricingQueue } from "./queues/robotQueue";
import { MLRobotService } from "./services/mlRobotService";
import { MLPriceService } from "./services/mlPriceService";
import { logSystemEvent } from "./utils/logger";

dotenv.config();

async function runWorker() {
    const workerType = process.env.WORKER_TYPE || 'all'; // 'pricing', 'robot', 'all'
    console.log(`🤖 [WORKER] Iniciando sistema de filas (Modo: ${workerType})...`);

    let clientWorker, performanceWorker, pricingWorker;

    // --- WORKER DE ROBÔ (AUDITORIA E PERFORMANCE) ---
    if (workerType === 'robot' || workerType === 'all') {
        clientWorker = new Worker('client-audit-queue', async (job: any) => {
            const { ownerId } = job.data;
            console.log(`[WORKER] Processando Auditoria Geral: ${ownerId}`);
            await MLRobotService.checkGeneralMetadata(ownerId);
        }, { connection: redisConnection, concurrency: 1 });

        performanceWorker = new Worker('performance-batch-queue', async (job: any) => {
            const { ownerId, itemIds } = job.data;
            console.log(`[WORKER] Processando Lote de Performance (${itemIds.length} itens) para ${ownerId}`);
            await MLRobotService.checkPerformanceBatch(ownerId, itemIds);
        }, { connection: redisConnection, concurrency: 1 });

        clientWorker.on('failed', async (job: any, err: any) => {
            console.error(`❌ [WORKER] Falha no job de auditoria ${job?.id}:`, err.message);
            await logSystemEvent('critical', `[ROBOT] Falha definitiva na auditoria: ${job?.data?.ownerId}`, { job_id: job?.id }, err.message);
        });

        performanceWorker.on('failed', async (job: any, err: any) => {
            console.error(`❌ [WORKER] Falha no job de performance ${job?.id}:`, err.message);
            await logSystemEvent('critical', `[ROBOT] Falha definitiva na performance: ${job?.data?.ownerId}`, { job_id: job?.id }, err.message);
        });

        console.log("✅ [WORKER] Filas de ROBÔ (Auditoria/Performance) ativas.");
    }

    // --- WORKER DE PRECIFICAÇÃO ---
    if (workerType === 'pricing' || workerType === 'all') {
        pricingWorker = new Worker('pricing-batch-queue', async (job: any) => {
            const { ownerId, items, taxRate } = job.data;
            console.log(`[WORKER] Processando Lote de Precificação (${items.length} itens) para ${ownerId}`);
            await MLPriceService.processRecalculateBatch(ownerId, items, taxRate);
        }, { connection: redisConnection, concurrency: 1 });

        pricingWorker.on('failed', async (job: any, err: any) => {
            console.error(`❌ [WORKER] Falha no job de precificação ${job?.id}:`, err.message);
            await logSystemEvent('critical', `[PRICING] Falha definitiva no recalculo: ${job?.data?.ownerId}`, { job_id: job?.id }, err.message);
        });

        console.log("✅ [WORKER] Fila de PRECIFICAÇÃO ativa.");
    }

    console.log("✅ [WORKER] Workers aguardando tarefas no Redis.");

    // Lógica para encerrar o worker em GitHub Actions quando a fila esvaziar
    let idleTimeout: NodeJS.Timeout;

    const resetIdleTimeout = () => {
        if (idleTimeout) clearTimeout(idleTimeout);
        idleTimeout = setTimeout(async () => {
            const clientJobs = clientWorker ? await getClientQueue().getWaitingCount() : 0;
            const perfJobs = performanceWorker ? await getPerformanceBatchQueue().getWaitingCount() : 0;
            const pricingJobs = pricingWorker ? await getPricingQueue().getWaitingCount() : 0;
            
            if (clientJobs === 0 && perfJobs === 0 && pricingJobs === 0) {
                console.log("💤 [WORKER] Filas vazias por 30s. Encerrando worker.");
                process.exit(0);
            } else {
                resetIdleTimeout();
            }
        }, 30000);
    };

    if (clientWorker) clientWorker.on('completed', () => resetIdleTimeout());
    if (performanceWorker) performanceWorker.on('completed', () => resetIdleTimeout());
    if (pricingWorker) pricingWorker.on('completed', () => resetIdleTimeout());
    
    resetIdleTimeout();
}

runWorker().catch(err => {
    console.error("❌ [WORKER] Erro crítico ao iniciar workers:", err);
    process.exit(1);
});
