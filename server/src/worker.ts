import dotenv from "dotenv";
import { Worker } from "bullmq";
import { redisConnection } from "./config/redis";
import { getClientQueue, getPerformanceBatchQueue, getPricingQueue } from "./queues/robotQueue";
import { MLRobotService } from "./services/mlRobotService";
import { MLPriceService } from "./services/mlPriceService";
import { logSystemEvent } from "./utils/logger";

dotenv.config();

async function runWorker() {
    console.log("🤖 [WORKER] Iniciando sistema de filas do robô...");

    // Worker para Auditoria de Cliente (Metadados e Preços)
    const clientWorker = new Worker('client-audit-queue', async (job: any) => {
        const { ownerId } = job.data;
        console.log(`[WORKER] Processando Auditoria Geral: ${ownerId}`);
        
        await MLRobotService.checkGeneralMetadata(ownerId);
        await MLRobotService.checkPricingDivergence(ownerId);
        
    }, { 
        connection: redisConnection,
        concurrency: 1 // Um cliente por vez por worker para não estressar os metadados
    });

    // Worker para Lotes de Performance
    // concurrency: 1 → cada worker processa 1 lote por vez
    // Com 2 workers → máximo 2 lotes simultâneos = 10 chamadas simultâneas ao ML (seguro)
    const performanceWorker = new Worker('performance-batch-queue', async (job: any) => {
        const { ownerId, itemIds } = job.data;
        console.log(`[WORKER] Processando Lote de Performance (${itemIds.length} itens) para ${ownerId}`);
        
        await MLRobotService.checkPerformanceBatch(ownerId, itemIds);
        
    }, { 
        connection: redisConnection,
        concurrency: 1 // Controlado: 1 lote por vez por worker para não estressar a API do ML
    });

    // Worker para Lotes de Precificação
    const pricingWorker = new Worker('pricing-batch-queue', async (job: any) => {
        const { ownerId, items, taxRate } = job.data;
        console.log(`[WORKER] Processando Lote de Precificação (${items.length} itens) para ${ownerId}`);
        
        await MLPriceService.processRecalculateBatch(ownerId, items, taxRate);
        
    }, { 
        connection: redisConnection,
        concurrency: 1 // Processamento sequencial por worker para não estourar rate limit de frete/taxas
    });

    clientWorker.on('failed', async (job: any, err: any) => {
        console.error(`❌ [WORKER] Falha no job de auditoria ${job?.id}:`, err.message);
        await logSystemEvent(
            'critical',
            `[ROBOT] Falha definitiva na auditoria geral do cliente: ${job?.data?.ownerId}`,
            {
                job_id: job?.id,
                owner_id: job?.data?.ownerId,
                attempts_made: job?.attemptsMade,
            },
            err.stack || err.message
        );
    });

    performanceWorker.on('failed', async (job: any, err: any) => {
        console.error(`❌ [WORKER] Falha no job de performance ${job?.id}:`, err.message);
        await logSystemEvent(
            'critical',
            `[ROBOT] Falha definitiva no lote de performance para: ${job?.data?.ownerId}`,
            {
                job_id: job?.id,
                owner_id: job?.data?.ownerId,
                item_ids_count: job?.data?.itemIds?.length || 0,
                attempts_made: job?.attemptsMade,
            },
            err.stack || err.message
        );
    });

    pricingWorker.on('failed', async (job: any, err: any) => {
        console.error(`❌ [WORKER] Falha no job de precificação ${job?.id}:`, err.message);
        await logSystemEvent(
            'critical',
            `[PRICING] Falha definitiva no lote de recalculo para: ${job?.data?.ownerId}`,
            {
                job_id: job?.id,
                owner_id: job?.data?.ownerId,
                items_count: job?.data?.items?.length || 0,
                attempts_made: job?.attemptsMade,
            },
            err.stack || err.message
        );
    });

    console.log("✅ [WORKER] Workers aguardando tarefas no Redis.");

    // Lógica para encerrar o worker em GitHub Actions quando a fila esvaziar
    // Se ficar 30 segundos sem tarefas, ele encerra para não gastar minutos do Git à toa
    let idleTimeout: NodeJS.Timeout;

    const resetIdleTimeout = () => {
        if (idleTimeout) clearTimeout(idleTimeout);
        idleTimeout = setTimeout(async () => {
        const clientJobs = await getClientQueue().getWaitingCount();
        const perfJobs = await getPerformanceBatchQueue().getWaitingCount();
        const pricingJobs = await getPricingQueue().getWaitingCount();
            
            if (clientJobs === 0 && perfJobs === 0 && pricingJobs === 0) {
                console.log("💤 [WORKER] Filas vazias por 30s. Encerrando worker para economizar recursos.");
                process.exit(0);
            } else {
                resetIdleTimeout();
            }
        }, 30000);
    };

    clientWorker.on('completed', () => resetIdleTimeout());
    performanceWorker.on('completed', () => resetIdleTimeout());
    pricingWorker.on('completed', () => resetIdleTimeout());
    
    // Inicia o primeiro timeout
    resetIdleTimeout();
}

runWorker().catch(err => {
    console.error("❌ [WORKER] Erro crítico ao iniciar workers:", err);
    process.exit(1);
});
