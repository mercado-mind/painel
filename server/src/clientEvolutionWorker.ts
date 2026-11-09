/**
 * Fila da "Evolução do cliente": coleta e guarda o "antes" (30 dias antes do início do contrato).
 * Em produção roda dentro do commerce-worker (commerceDailyWorker importa startClientEvolutionWorker).
 * Também pode rodar sozinho (`node dist/clientEvolutionWorker.js`), sem as outras filas, para testes.
 */
import './config/env';
import { Worker } from 'bullmq';
import { redis, redisConnection } from './config/redis';
import { CLIENT_EVOLUTION_QUEUE, ClientEvolutionJob, closeClientEvolutionQueue, enqueueClientEvolution, getClientEvolutionQueue } from './queues/clientEvolutionQueue';
import { ClientEvolutionService } from './services/clientEvolutionService';

type EvolutionJobData = ClientEvolutionJob | { sweep: true };

/** Varredura: todo cliente com contrato ganha o registro do "antes"; os que ainda coletam entram na fila. */
export async function sweepClientEvolution() {
    const clients = await ClientEvolutionService.clients();
    let queued = 0, withoutContract = 0, failed = 0;
    for (const client of clients) {
        try {
            const row = await ClientEvolutionService.ensureBaseline(client.ownerId);
            if (!row) { withoutContract += 1; continue; }
            if (row.status === 'pending') { await enqueueClientEvolution(client.ownerId, 'sweep'); queued += 1; }
        } catch (error: any) {
            failed += 1;
            console.error(`[EVOLUCAO] Varredura: ${client.ownerId} falhou:`, error?.message || error);
        }
    }
    console.log(`[EVOLUCAO] Varredura: ${clients.length} clientes, ${queued} na fila, ${withoutContract} sem contrato, ${failed} com erro.`);
    return { clients: clients.length, queued, withoutContract, failed };
}

export function startClientEvolutionWorker() {
    const worker = new Worker<EvolutionJobData>(CLIENT_EVOLUTION_QUEUE, async (job) => {
        if ('sweep' in job.data) return sweepClientEvolution();
        const result = await ClientEvolutionService.runBaseline(job.data.ownerId);
        console.log(`[EVOLUCAO] ${job.data.ownerId} (${job.data.reason}):`, result);
        return result;
    }, { connection: redisConnection, concurrency: 1, lockDuration: 30 * 60_000 });
    worker.on('failed', (job, error) => console.error(`[EVOLUCAO] ${job?.id} falhou:`, error.message));
    worker.on('error', (error) => console.error('[EVOLUCAO] Infraestrutura:', error.message));
    void getClientEvolutionQueue().upsertJobScheduler('client-evolution-sweep-v1', { pattern: '17 6 * * *', tz: 'America/Sao_Paulo' }, { name: 'sweep', data: { sweep: true } as any })
        .then(() => console.log(`[EVOLUCAO] Fila ${CLIENT_EVOLUTION_QUEUE} ativa; varredura diária às 06:17.`))
        .catch((error) => console.error('[EVOLUCAO] Não foi possível agendar a varredura:', error.message));
    return {
        worker,
        async close() {
            await worker.close();
            await closeClientEvolutionQueue();
        },
    };
}

// Execução isolada (teste/homologação): só esta fila. EVOLUTION_SWEEP_ON_START=true roda uma varredura ao subir.
if (require.main === module) {
    const running = startClientEvolutionWorker();
    if (process.env.EVOLUTION_SWEEP_ON_START === 'true') {
        void getClientEvolutionQueue().add('sweep', { sweep: true } as any, { jobId: `client-evolution-sweep-boot-${Date.now()}` })
            .then(() => console.log('[EVOLUCAO] Varredura inicial enfileirada.'))
            .catch((error) => console.error('[EVOLUCAO] Varredura inicial falhou:', error.message));
    }
    let closing = false;
    const shutdown = async () => {
        if (closing) return;
        closing = true;
        await running.close();
        redis.disconnect();
        process.exit(0);
    };
    process.once('SIGTERM', () => void shutdown());
    process.once('SIGINT', () => void shutdown());
}
