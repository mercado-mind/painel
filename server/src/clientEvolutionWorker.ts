/**
 * Fila da "Evolução do cliente": coleta e guarda o "antes" (30 dias antes do início do contrato).
 * Em produção roda dentro do commerce-worker (commerceDailyWorker importa startClientEvolutionWorker).
 * Também pode rodar sozinho (`node dist/clientEvolutionWorker.js`), sem as outras filas, para testes.
 *
 * Não há rotina agendada: a fila só trabalha quando o cliente conecta o Mercado Livre ou quando alguém abre
 * o cliente na tela (e o "antes" é novo ou a data do contrato mudou). Se ainda faltam dias, o próprio job
 * se reagenda (RETRY_DELAY_MS) até o limite de tentativas; depois o "antes" fecha como parcial.
 */
import './config/env';
import { Worker } from 'bullmq';
import { redis, redisConnection } from './config/redis';
import { CLIENT_EVOLUTION_QUEUE, ClientEvolutionJob, closeClientEvolutionQueue, enqueueClientEvolution, enqueueClientEvolutionSoon, getClientEvolutionQueue } from './queues/clientEvolutionQueue';
import { ClientEvolutionService } from './services/clientEvolutionService';

type EvolutionJobData = ClientEvolutionJob | { sweep: true };
/** Nova tentativa do "antes" que ainda tem dias faltando. */
const RETRY_DELAY_MS = 6 * 60 * 60_000;
/** Rotina diária antiga (06:17), removida: o worker apaga o agendamento se ainda existir no Redis. */
const LEGACY_SWEEP_SCHEDULER = 'client-evolution-sweep-v1';

/** Varredura manual (EVOLUTION_SWEEP_ON_START=true): todo cliente com contrato ganha o "antes"; os pendentes entram na fila. */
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
    // Ainda faltam dias do "antes": tenta de novo mais tarde (o job já terminou, então o mesmo id pode voltar).
    worker.on('completed', (job, result: any) => {
        if ('sweep' in job.data || result?.status !== 'pending') return;
        void enqueueClientEvolutionSoon(job.data.ownerId, job.data.reason, RETRY_DELAY_MS);
    });
    worker.on('failed', (job, error) => console.error(`[EVOLUCAO] ${job?.id} falhou:`, error.message));
    worker.on('error', (error) => console.error('[EVOLUCAO] Infraestrutura:', error.message));
    void getClientEvolutionQueue().removeJobScheduler(LEGACY_SWEEP_SCHEDULER)
        .then((removed) => console.log(`[EVOLUCAO] Fila ${CLIENT_EVOLUTION_QUEUE} ativa (sem rotina agendada)${removed ? '; rotina antiga das 06:17 removida' : ''}.`))
        .catch((error) => console.error('[EVOLUCAO] Não foi possível conferir a rotina antiga:', error.message));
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
