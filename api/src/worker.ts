import dotenv from "dotenv";
import { Worker } from "bullmq";
import { redisConnection } from "./config/redis";
import { clientQueue, performanceBatchQueue } from "./queues/robotQueue";
import { MLRobotService } from "./services/mlRobotService";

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
    const performanceWorker = new Worker('performance-batch-queue', async (job: any) => {
        const { ownerId, itemIds } = job.data;
        console.log(`[WORKER] Processando Lote de Performance (${itemIds.length} itens) para ${ownerId}`);
        
        await MLRobotService.checkPerformanceBatch(ownerId, itemIds);
        
    }, { 
        connection: redisConnection,
        concurrency: 2 // Pode processar 2 lotes simultâneos por worker
    });

    clientWorker.on('failed', (job: any, err: any) => {
        console.error(`❌ [WORKER] Falha no job de auditoria ${job?.id}:`, err.message);
    });

    performanceWorker.on('failed', (job: any, err: any) => {
        console.error(`❌ [WORKER] Falha no job de performance ${job?.id}:`, err.message);
    });

    console.log("✅ [WORKER] Workers aguardando tarefas no Redis.");

    // Lógica para encerrar o worker em GitHub Actions quando a fila esvaziar
    // Se ficar 30 segundos sem tarefas, ele encerra para não gastar minutos do Git à toa
    let idleTimeout: NodeJS.Timeout;

    const resetIdleTimeout = () => {
        if (idleTimeout) clearTimeout(idleTimeout);
        idleTimeout = setTimeout(async () => {
            const clientJobs = await clientQueue.getWaitingCount();
            const perfJobs = await performanceBatchQueue.getWaitingCount();
            
            if (clientJobs === 0 && perfJobs === 0) {
                console.log("💤 [WORKER] Filas vazias por 30s. Encerrando worker para economizar recursos.");
                process.exit(0);
            } else {
                resetIdleTimeout();
            }
        }, 30000);
    };

    clientWorker.on('completed', () => resetIdleTimeout());
    performanceWorker.on('completed', () => resetIdleTimeout());
    
    // Inicia o primeiro timeout
    resetIdleTimeout();
}

runWorker().catch(err => {
    console.error("❌ [WORKER] Erro crítico ao iniciar workers:", err);
    process.exit(1);
});
