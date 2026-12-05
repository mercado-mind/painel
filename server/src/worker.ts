import dotenv from "dotenv";
import { DelayedError, Worker } from "bullmq";
import { robotRequeueDelay } from "./services/robotJobRules";
import { redis, redisConnection } from "./config/redis";
import { COMERCIAL_SYNC_QUEUE, SDR_ROUND_QUEUE, registerComercialSchedule, registerSdrMonitorSchedule } from "./queues/comercialQueue";
import { monitorEnabled, runSdrContextFor, runSdrMessagesFor, runSdrMonitor } from "./services/sdrMonitor";
import { runSdrWrite } from "./services/sdrCrmWrite";
import { runSdrNovos } from "./services/sdrNovos";
import { runSdrFicha } from "./services/sdrLead";
import { runSdrAgenda } from "./services/sdrAgenda";
import { runSdrIa } from "./services/sdrIaRunner";
import { runWeeklyLearning } from "./services/sdrLearning";
import { runSdrRound } from "./services/sdrRobot";
import { runComercialSync } from "./services/comercialSync";
import { MARKETING_FILL_QUEUE } from "./queues/marketingQueue";
import { runMarketingFill } from "./services/marketingFillJob";
import { getClientQueue, getPerformanceBatchQueue, getPricingQueue, getPricingImportQueue } from "./queues/robotQueue";
import { MLRobotService } from "./services/mlRobotService";
import { MLPriceService } from "./services/mlPriceService";
import { PricingImportService } from "./services/pricingImportService";
import { RobotRunService } from "./services/robotRunService";
import { logSystemEvent } from "./utils/logger";
import { METRICS_REFRESH_QUEUE } from "./queues/metricsQueue";
import { MetricsRefreshJobService } from "./services/metricsRefreshJobService";
import { flushObservability, installAxiosObservability } from "./utils/observability";
import {
    METRICS_BACKFILL_QUEUE,
    METRICS_DAILY_QUEUE,
    getMetricsDailyQueue,
} from "./queues/metricsDailyQueue";
import { MetricsDailyJob, MetricsDailySnapshotService } from "./services/metricsDailySnapshotService";
import { MLHealthRefreshService } from "./services/mlHealthRefreshService";
import { runWithObservabilityContext } from "./utils/observability";
import { runOperationShadow } from "./ml/telemetry/operationShadow";
import { getHealthRefreshQueue, HEALTH_REFRESH_QUEUE } from "./queues/healthQueue";
import { dateRangeEndingAt, MetricsDailyRunService, previousLocalDate } from "./services/metricsDailyRunService";
import { LISTING_SYNC_QUEUE } from "./queues/listingSyncQueue";
import { ListingSyncJobService } from "./services/listingSyncJobService";
import {
    CLIENT_AUDIT_QUEUE,
    PERFORMANCE_BATCH_QUEUE,
    PRICING_BATCH_QUEUE,
    PRICING_IMPORT_QUEUE,
    QUEUE_NAMESPACE,
} from "./queues/queueNames";
import { PROMOTION_TRANSFER_QUEUE } from "./queues/promotionTransferQueue";
import { PromotionTransferJobService } from "./services/promotionTransferJobService";
import { CLICKUP_WEBHOOK_QUEUE } from "./queues/clickupWebhookQueue";
import { ClickUpWebhookJob, ClickUpWebhookJobService } from "./services/clickupWebhookJobService";
import { ANUNCIO_FLOW_QUEUE } from "./queues/anuncioFlowQueue";
import { AnuncioFlowJobService } from "./services/anuncioFlowJobService";
import { ANUNCIO_PUBLISH_QUEUE } from "./queues/anuncioPublishQueue";
import { AnuncioPublishJobService } from "./services/anuncioPublishJobService";
import { scheduleCommentWebhookSetupOnBoot } from "./services/clickupWebhookCommentSetupRuntime";

dotenv.config();

let metricsExecutionTail: Promise<void> = Promise.resolve();
const managedWorkers: Worker[] = [];
let shuttingDown = false;
const WORKER_SHUTDOWN_TIMEOUT_MS = Math.max(
    5_000,
    Number(process.env.WORKER_SHUTDOWN_TIMEOUT_MS) || 110_000,
);

function manageWorker<T extends Worker>(worker: T): T {
    managedWorkers.push(worker);
    worker.on('error', (error) => {
        console.error(`[WORKER] Erro de infraestrutura na fila ${worker.name}:`, error.message);
    });
    return worker;
}

async function shutdownWorker(signal: NodeJS.Signals): Promise<void> {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[WORKER] ${signal} recebido. Encerrando sem aceitar novos jobs...`);

    const gracefulClose = Promise.allSettled(managedWorkers.map((worker) => worker.close()));
    const closedInTime = await Promise.race([
        gracefulClose.then(() => true),
        new Promise<boolean>((resolve) => setTimeout(() => resolve(false), WORKER_SHUTDOWN_TIMEOUT_MS)),
    ]);

    if (!closedInTime) {
        // BullMQ recupera o job pelo mecanismo de stalled jobs quando o processo
        // termina antes da conclusão. Não chamamos close(true) sobre um close()
        // já pendente, pois ambos compartilham a mesma promessa interna.
        console.error("[WORKER] Prazo de encerramento excedido; o BullMQ recuperará jobs interrompidos.");
    }

    await Promise.race([
        flushObservability(),
        new Promise((resolve) => setTimeout(resolve, 5_000)),
    ]);
    redis.disconnect();
    process.exit(closedInTime ? 0 : 1);
}

process.once('SIGTERM', () => { void shutdownWorker('SIGTERM'); });
process.once('SIGINT', () => { void shutdownWorker('SIGINT'); });

async function exitWorker(code: number): Promise<never> {
    await Promise.race([
        flushObservability(),
        new Promise((resolve) => setTimeout(resolve, 10_000)),
    ]);
    process.exit(code);
}

async function runMetricsExclusive<T>(work: () => Promise<T>): Promise<T> {
    const previous = metricsExecutionTail;
    let release!: () => void;
    metricsExecutionTail = new Promise<void>((resolve) => { release = resolve; });
    await previous;
    try {
        return await work();
    } finally {
        release();
    }
}

async function runWorker() {
    const workerType = process.env.WORKER_TYPE || "all"; // "metrics", "metrics-daily", "metrics-backfill", "health", "listings", "background", "pricing", "robot", "all"
    const dedicatedListingsWorkerEnabled = process.env.LISTINGS_DEDICATED_WORKER_ENABLED === "true";
    const isRobotDailyRun = Boolean(process.env.ROBOT_RUN_SOURCE) && (workerType === "robot" || workerType === "all");
    console.log(`[WORKER] Iniciando sistema de filas (Modo: ${workerType})...`);
    console.log(`[WORKER] Namespace das filas: ${QUEUE_NAMESPACE}`);

    let clientWorker: Worker | undefined;
    let performanceWorker: Worker | undefined;
    let pricingWorker: Worker | undefined;
    let pricingImportWorker: Worker | undefined;
    let metricsWorker: Worker | undefined;
    let metricsDailyWorker: Worker | undefined;
    let metricsBackfillWorker: Worker | undefined;
    let healthWorker: Worker | undefined;
    let listingSyncWorker: Worker | undefined;
    let promotionTransferWorker: Worker | undefined;
    let clickupWebhookWorker: Worker | undefined;

    // Worker persistente do Railway. Não altera nem consome as filas dos robôs.
    if (workerType === "metrics" || workerType === "background") {
        // Metrics runs in a separate process and does not use the API bootstrap.
        // Install the interceptors here so outbound calls share the job operation_id.
        installAxiosObservability();

        metricsWorker = manageWorker(new Worker(METRICS_REFRESH_QUEUE, async (job: any) => {
            console.log(`[WORKER] Processando Metrics Refresh: ${job.data.refreshJobId}`);
            await MetricsDailySnapshotService.waitForDailyPriority();
            await runMetricsExclusive(() => MetricsRefreshJobService.process(job.data));
        }, { connection: redisConnection, concurrency: 1 }));

        metricsWorker.on("failed", async (job: any, err: any) => {
            console.error(`[WORKER] Falha no Metrics Refresh ${job?.id}:`, err.message);
            const attempts = Number(job?.opts?.attempts || 1);
            if (job && job.attemptsMade >= attempts) {
                await MetricsRefreshJobService.markFailed(job.data.refreshJobId, err.message)
                    .catch((persistError: any) => console.error("[WORKER] Falha ao persistir erro de Metrics:", persistError.message));
            }
        });

        console.log("[WORKER] Fila persistente de METRICS ativa.");
    }

    if (workerType === "metrics" || workerType === "metrics-daily") {
        if (workerType === "metrics-daily") installAxiosObservability();
        metricsDailyWorker = manageWorker(new Worker(METRICS_DAILY_QUEUE, async (job: any) => {
            console.log(`[WORKER] Processando snapshot Metrics: ${job.data.ownerId} / ${job.data.metricDate}`);
            await runMetricsExclusive(() => MetricsDailySnapshotService.process(job.data as MetricsDailyJob));
        }, { connection: redisConnection, concurrency: 1 }));

        metricsDailyWorker.on("failed", async (job: any, err: any) => {
            console.error(`[WORKER] Falha no snapshot Metrics ${job?.id}:`, err.message);
            const attempts = Number(job?.opts?.attempts || 1);
            if (job && job.attemptsMade >= attempts) {
                await MetricsDailySnapshotService.markFailed(job.data, err.message)
                    .catch((persistError: any) => console.error("[WORKER] Falha ao persistir erro diário:", persistError.message));
            }
        });
        console.log(workerType === "metrics"
            ? "[WORKER] Fila persistente de SNAPSHOTS METRICS ativa."
            : "[WORKER] Fila efêmera de METRICS DIÁRIO ativa.");
    }

    if (workerType === "metrics" || workerType === "metrics-backfill" || workerType === "background") {
        if (workerType === "metrics-backfill") installAxiosObservability();
        metricsBackfillWorker = manageWorker(new Worker(METRICS_BACKFILL_QUEUE, async (job: any) => {
            console.log(`[WORKER] Processando backfill Metrics: ${job.data.ownerId} / ${job.data.metricDate}`);
            await runMetricsExclusive(() => MetricsDailySnapshotService.process(job.data as MetricsDailyJob, 'worker:metrics-backfill'));
        }, { connection: redisConnection, concurrency: 1 }));

        metricsBackfillWorker.on("failed", async (job: any, err: any) => {
            console.error(`[WORKER] Falha no backfill Metrics ${job?.id}:`, err.message);
            const attempts = Number(job?.opts?.attempts || 1);
            if (job && job.attemptsMade >= attempts) {
                await MetricsDailySnapshotService.markFailed(job.data, err.message)
                    .catch((persistError: any) => console.error("[WORKER] Falha ao persistir erro de backfill:", persistError.message));
            }
        });
        console.log("[WORKER] Fila persistente de BACKFILL METRICS ativa.");
    }

    if (workerType === "robot" || workerType === "all") {
        clientWorker = manageWorker(new Worker(CLIENT_AUDIT_QUEUE, async (job: any, token?: string) => {
            const { ownerId } = job.data;
            console.log(`[WORKER] Processando Auditoria Geral: ${ownerId}`);
            try {
                await MLRobotService.checkGeneralMetadata(ownerId);
            } catch (err: any) {
                // Limite do ML durante a auditoria: refaz mais tarde sem gastar tentativa (não fica com resultado incompleto).
                const delay = robotRequeueDelay(err, Number(job.timestamp));
                if (delay !== null && token) {
                    console.log(`[WORKER] Auditoria ${job.id} reagendada em ${Math.round(delay / 1000)}s: ${err.message}`);
                    await job.moveToDelayed(Date.now() + delay, token);
                    throw new DelayedError();
                }
                throw err;
            }
        }, { connection: redisConnection, concurrency: 1 }));

        performanceWorker = manageWorker(new Worker(PERFORMANCE_BATCH_QUEUE, async (job: any, token?: string) => {
            const { ownerId, itemIds } = job.data;
            console.log(`[WORKER] Processando Lote de Performance (${itemIds.length} itens) para ${ownerId}`);
            try {
                await MLRobotService.checkPerformanceBatch(ownerId, itemIds);
            } catch (err: any) {
                // Cliente ocupado ou limite do ML: volta para a fila mais tarde sem gastar tentativa.
                const delay = robotRequeueDelay(err, Number(job.timestamp));
                if (delay !== null && token) {
                    console.log(`[WORKER] Lote ${job.id} reagendado em ${Math.round(delay / 1000)}s: ${err.message}`);
                    await job.moveToDelayed(Date.now() + delay, token);
                    throw new DelayedError();
                }
                throw err;
            }
        }, { connection: redisConnection, concurrency: 1 }));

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

    if (workerType === "health" || workerType === "background" || workerType === "all") {
        if (workerType === "health" || workerType === "background") installAxiosObservability();
        healthWorker = manageWorker(new Worker(HEALTH_REFRESH_QUEUE, async (job: any) => {
            const { ownerId, itemIds } = job.data;
            console.log(`[WORKER] Atualizando cache de Health (${itemIds.length} itens) para ${ownerId}`);
            return runWithObservabilityContext({
                request_id: `health-refresh:${job.id}`,
                owner_id: ownerId,
                route: 'worker:health-refresh-queue',
                method: 'JOB',
            }, () => runOperationShadow(
                'HEALTH_REFRESH',
                { items: itemIds.length },
                () => MLHealthRefreshService.refreshBatch(ownerId, itemIds),
            ));
        }, { connection: redisConnection, concurrency: 1 }));

        healthWorker.on("failed", async (job: any, err: any) => {
            console.error(`[WORKER] Falha no refresh de Health ${job?.id}:`, err.message);
            await logSystemEvent("error", `[HEALTH_REFRESH] Falha definitiva: ${job?.data?.ownerId}`, {
                job_id: job?.id,
                ownerId: job?.data?.ownerId,
            }, err.message);
        });
        console.log("[WORKER] Fila dedicada de HEALTH ativa.");
    }

    if (workerType === "listings" || workerType === "all"
        || (workerType === "background" && !dedicatedListingsWorkerEnabled)) {
        if (workerType === "listings") installAxiosObservability();
        listingSyncWorker = manageWorker(new Worker(LISTING_SYNC_QUEUE, async (job: any) => {
            console.log(`[WORKER] Processando LISTINGS_SYNC ${job.data.syncJobId} para ${job.data.ownerId}`);
            await ListingSyncJobService.process(job.data);
        }, { connection: redisConnection, concurrency: 2 }));

        listingSyncWorker.on("failed", async (job: any, err: any) => {
            console.error(`[WORKER] Falha no LISTINGS_SYNC ${job?.id}:`, err.message);
            const attempts = Number(job?.opts?.attempts || 1);
            if (job && job.attemptsMade >= attempts) {
                await ListingSyncJobService.markFailed(job.data.syncJobId, job.data.ownerId, err.message)
                    .catch((persistError: any) => console.error("[WORKER] Falha ao persistir erro de LISTINGS_SYNC:", persistError.message));
            }
        });
        console.log("[WORKER] Fila persistente de LISTINGS_SYNC ativa.");
    }

    if (workerType === "background" || workerType === "all") {
        clickupWebhookWorker = manageWorker(new Worker(CLICKUP_WEBHOOK_QUEUE, async (job: any) => {
            console.log(`[WORKER] Processando CLICKUP_WEBHOOK ${job.data.event} / ${job.data.taskId}`);
            await ClickUpWebhookJobService.process(job.data as ClickUpWebhookJob);
        }, { connection: redisConnection, concurrency: 4 }));
        console.log("[WORKER] Fila persistente de CLICKUP_WEBHOOK ativa.");

        // [Fase 1] Fluxo de anúncio (geração de imagem). Concurrency 1: geração é pesada.
        const anuncioFlowWorker = manageWorker(new Worker(ANUNCIO_FLOW_QUEUE, async (job: any) => {
            console.log(`[WORKER] Processando ANUNCIO_FLOW tarefa ${job.data.taskId}`);
            await AnuncioFlowJobService.process(job.data);
        }, { connection: redisConnection, concurrency: 1 }));
        anuncioFlowWorker.on("failed", async (job: any, err: any) => {
            console.error(`[WORKER] Falha no ANUNCIO_FLOW ${job?.id}:`, err.message);
            const attempts = Number(job?.opts?.attempts || 1);
            if (job && job.attemptsMade >= attempts) {
                await AnuncioFlowJobService.markFailed(job.data.taskId, err.message).catch(() => {});
            }
        });
        console.log("[WORKER] Fila persistente de ANUNCIO_FLOW ativa.");

        // [Fase 2] Publicação do anúncio (copy + ML). Concurrency 1.
        const anuncioPublishWorker = manageWorker(new Worker(ANUNCIO_PUBLISH_QUEUE, async (job: any) => {
            console.log(`[WORKER] Processando ANUNCIO_PUBLISH tarefa ${job.data.taskId}`);
            await AnuncioPublishJobService.process(job.data);
        }, { connection: redisConnection, concurrency: 1 }));
        anuncioPublishWorker.on("failed", async (job: any, err: any) => {
            console.error(`[WORKER] Falha no ANUNCIO_PUBLISH ${job?.id}:`, err.message);
            const attempts = Number(job?.opts?.attempts || 1);
            if (job && job.attemptsMade >= attempts) {
                await AnuncioPublishJobService.markFailed(job.data.taskId, err.message).catch(() => {});
            }
        });
        console.log("[WORKER] Fila persistente de ANUNCIO_PUBLISH ativa.");
        // Confere/acrescenta os eventos de comentário no webhook (lock evita execução dupla).
        scheduleCommentWebhookSetupOnBoot();

        const promotionTransferConcurrency = Math.min(4, Math.max(1, Number(process.env.PROMOTION_TRANSFER_CONCURRENCY) || 2));
        promotionTransferWorker = manageWorker(new Worker(PROMOTION_TRANSFER_QUEUE, async (job: any) => {
            console.log(`[WORKER] Processando PROMOTION_TRANSFER ${job.data.transferJobId}`);
            await PromotionTransferJobService.process(job.data);
        }, { connection: redisConnection, concurrency: promotionTransferConcurrency }));

        promotionTransferWorker.on("failed", async (job: any, err: any) => {
            console.error(`[WORKER] Falha no PROMOTION_TRANSFER ${job?.id}:`, err.message);
            const attempts = Number(job?.opts?.attempts || 1);
            if (job && job.attemptsMade >= attempts) {
                await PromotionTransferJobService.markFailed(job.data.transferJobId, err.message)
                    .catch((persistError: any) => console.error("[WORKER] Falha ao persistir erro de PROMOTION_TRANSFER:", persistError.message));
            }
        });
        console.log("[WORKER] Fila persistente de PROMOTION_TRANSFER ativa.");

    }

    // Comercial (DataCrazy, de hora em hora) e Marketing (Meta/Instagram/DataCrazy sob demanda).
    // Roda no worker "background" (homologação) ou num worker só deles: WORKER_TYPE=marketing (produção).
    if (workerType === "background" || workerType === "all" || workerType === "marketing") {
        // Comercial: sincroniza o DataCrazy (só leitura) de hora em hora. Em produção exige MARKETING_PERSISTENCE_ENABLED=true
        // (runComercialSync recusa outro banco). Desligue com COMERCIAL_SYNC_ENABLED=false.
        if (process.env.COMERCIAL_SYNC_ENABLED !== "false") {
            manageWorker(new Worker(COMERCIAL_SYNC_QUEUE, async (job: any) => {
                const result = await runComercialSync(job?.data?.trigger === "refresh" ? "refresh" : "cron");
                console.log("[COMERCIAL-SYNC]", JSON.stringify({ ok: result.ok, skipped: (result as any).skipped || null, errors: (result as any).errors || [] }));
            }, { connection: redisConnection, concurrency: 1 }));
            // Operação SDR: rodada pedida pelo botão Atualizar (uma por vez; progresso gravado para a tela).
            manageWorker(new Worker(SDR_ROUND_QUEUE, async (job: any) => {
                if (job?.name === "sdr-monitor") {
                    const r = await runSdrMonitor();
                    console.log("[SDR-MONITOR]", r.summary);
                    return;
                }
                if (job?.name === "sdr-novos") { if (monitorEnabled()) console.log("[SDR-NOVOS]", (await runSdrNovos()).summary); return; }
                if (job?.name === "sdr-fecha-dia") { const { fecharODiaAutomatico } = await import("./routes/comercialRoutes"); console.log("[SDR-FECHA-DIA]", await fecharODiaAutomatico()); return; }
                // 24/11: a cadência e a agenda não dependem mais do "monitor" (desligado em 09/11 por causa do limite do DataCrazy, o que parou
                // a cadência junto). Quem liga e desliga a cadência é o modo da aba Cadência (simulação ou real).
                if (job?.name === "sdr-cadencia") { const { rodarCadencia, rodarConviteAula } = await import("./routes/comercialRoutes"); console.log("[SDR-CADENCIA]", await rodarCadencia()); console.log("[SDR-AULA]", await rodarConviteAula()); return; }
                if (job?.name === "sdr-hook") { // aviso do DataCrazy: mensagem nova chegou
                    const key = process.env.DATACRAZY_API_KEY?.trim(); let conv = "sem chave";
                    if (key) { try { const { syncConversations } = await import("./services/comercialSync"); const r = await syncConversations(key, {}, true); conv = `${r.conversations} conversa(s) atualizada(s)`; } catch (e: any) { conv = `erro: ${String(e?.message || e).slice(0, 80)}`; } }
                    const r = await runSdrIa(); console.log("[SDR-HOOK]", conv, "·", r.summary); return;
                }
                if (job?.name === "sdr-ia") { const r = await runSdrIa(); if (r.summary !== "IA inativa") console.log("[SDR-IA]", r.summary); return; }
                if (job?.name === "sdr-evo") { const { runSdrIaEvo } = await import("./services/sdrIaEvo"); console.log("[SDR-EVO]", (await runSdrIaEvo(String(job?.data?.phoneKey || ""), Date.now(), job?.data?.msgId ? String(job.data.msgId) : undefined)).summary); return; }
                if (job?.name === "sdr-evo-novo") { const { runEvoDesconhecido } = await import("./services/sdrIaEvo"); console.log("[SDR-EVO]", (await runEvoDesconhecido(job?.data?.msg)).summary); return; }
                if (job?.name === "sdr-alerta") { const { runAlertaLigacao } = await import("./services/sdrAlerta"); console.log("[SDR-ALERTA]", (await runAlertaLigacao(String(job?.data?.leadId || ""), Date.now(), (job?.attemptsMade ?? 0) >= ((job?.opts?.attempts ?? 1) - 1))).summary); return; } // erro lançado = nova tentativa
                if (job?.name === "sdr-trilhas") { const { rodarTrilhas } = await import("./services/sdrTrilhasRunner"); const r = await rodarTrilhas(); if (r.summary !== "trilhas desligadas") console.log("[SDR-TRILHAS]", r.summary); return; }
                if (job?.name === "sdr-alerta-resposta") { const { responderAlerta } = await import("./services/sdrAlerta"); console.log("[SDR-ALERTA]", (await responderAlerta(String(job?.data?.body || ""), job?.data?.quoted ? String(job.data.quoted) : null)).summary); return; }
                if (job?.name === "sdr-operador") { const { responderOperador } = await import("./services/sdrOperador"); console.log("[SDR-OPERADOR]", (await responderOperador(String(job?.data?.body || ""), Date.now(), Array.isArray(job?.data?.itens) ? job.data.itens : [])).summary); return; }
                if (job?.name === "sdr-alerta-varrer") { const { varrerLeadsNovos } = await import("./services/sdrAlerta"); console.log("[SDR-ALERTA]", (await varrerLeadsNovos()).summary); return; }
                if (job?.name === "sdr-alerta-lista") { const { enviarListaPendentes } = await import("./services/sdrAlerta"); console.log("[SDR-ALERTA]", (await enviarListaPendentes()).summary); return; }
                if (job?.name === "sdr-agenda") { console.log("[SDR-AGENDA]", (await runSdrAgenda()).summary); return; }
                if (job?.name === "sdr-ficha") { console.log("[SDR-FICHA]", (await runSdrFicha(String(job?.data?.leadId || ""))).summary); return; }
                if (job?.name === "sdr-learning") { console.log("[SDR-LEARNING]", (await runWeeklyLearning()).summary); return; }
                if (job?.name === "sdr-write") { console.log("[SDR-WRITE]", (await runSdrWrite(job.data)).summary); return; }
                if (job?.name === "sdr-messages") { console.log("[SDR-MESSAGES]", (await runSdrMessagesFor(String(job?.data?.leadId || ""))).summary); return; }
                if (job?.name === "sdr-context") { console.log("[SDR-CONTEXT]", (await runSdrContextFor(String(job?.data?.leadId || ""))).summary); return; }
                await runSdrRound(String(job?.data?.roundId || ""));
            }, { connection: redisConnection, concurrency: 1 }));
            registerSdrMonitorSchedule().then(() => console.log("[WORKER] Rotinas da Operação SDR agendadas (agenda, IA no horário comercial, cadência na faixa dos lotes)."))
                .catch((error: any) => console.error("[WORKER] Falha ao agendar o monitor da Operação SDR:", error.message));
            // Marketing: só o worker chama Meta (Ads/Instagram) e DataCrazy; a API só enfileira. Uma busca por vez.
            manageWorker(new Worker(MARKETING_FILL_QUEUE, async (job: any) => {
                await runMarketingFill(job.data);
            }, { connection: redisConnection, concurrency: 1 }));
            registerComercialSchedule().then(() => console.log("[WORKER] Agenda do Comercial registrada (1 vez por dia, 06:30)."))
                .catch((error: any) => console.error("[WORKER] Falha ao registrar a agenda do Comercial:", error.message));
        }
    }

    if (workerType === "pricing" || workerType === "all") {
        pricingWorker = manageWorker(new Worker(PRICING_BATCH_QUEUE, async (job: any) => {
            const { ownerId, items, taxRate } = job.data;
            console.log(`[WORKER] Processando Lote de Precificacao (${items.length} itens) para ${ownerId}`);
            await MLPriceService.processRecalculateBatch(ownerId, items, taxRate);
        }, { connection: redisConnection, concurrency: 1 }));

        pricingImportWorker = manageWorker(new Worker(PRICING_IMPORT_QUEUE, async (job: any) => {
            const { ownerId, items, importJobId, batchIndex } = job.data;
            console.log(`[WORKER] Processando Importacao de Planilha (${items.length} linhas) para ${ownerId} | Job ${importJobId} | Lote ${batchIndex}`);
            await PricingImportService.processImportBatch(job.data);
        }, { connection: redisConnection, concurrency: 1 }));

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

    // Workers persistentes do Railway permanecem aguardando novos jobs.
    // O encerramento por ociosidade continua exclusivo dos workers efêmeros.
    if (metricsWorker || metricsBackfillWorker || workerType === 'health' || workerType === 'listings'
        || workerType === 'background' || workerType === 'marketing' || workerType === 'pricing') return;

    let idleTimeout: NodeJS.Timeout;
    const heartbeatInterval = isRobotDailyRun || Boolean(metricsDailyWorker)
        ? setInterval(() => {
            if (isRobotDailyRun) {
                RobotRunService.heartbeat().catch((error: any) => {
                    console.error("[ROBOT-RUN] Falha ao atualizar heartbeat:", error.message);
                });
            }
            if (metricsDailyWorker) {
                const metricDate = process.env.METRICS_DATE || previousLocalDate();
                MetricsDailyRunService.heartbeat(metricDate).catch((error: any) => {
                    console.error("[METRICS-DAILY] Falha ao atualizar heartbeat:", error.message);
                });
            }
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
                const metricsDailyQueue = metricsDailyWorker ? getMetricsDailyQueue() : undefined;
                const healthQueue = healthWorker ? getHealthRefreshQueue() : undefined;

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
                    metricsDailyQueue?.getWaitingCount() ?? 0,
                    metricsDailyQueue?.getActiveCount() ?? 0,
                    metricsDailyQueue?.getDelayedCount() ?? 0,
                    healthQueue?.getWaitingCount() ?? 0,
                    healthQueue?.getActiveCount() ?? 0,
                    healthQueue?.getDelayedCount() ?? 0,
                ]);

                const pendingJobs = counts.reduce((total, count) => total + count, 0);

                if (pendingJobs === 0) {
                    if (heartbeatInterval) clearInterval(heartbeatInterval);
                    if (isRobotDailyRun) await RobotRunService.markCompleted();
                    if (metricsDailyWorker) {
                        const metricDate = process.env.METRICS_DATE || previousLocalDate();
                        const backfillDays = Math.min(90, Math.max(1, Number(process.env.METRICS_BACKFILL_DAYS) || 1));
                        const dateFrom = dateRangeEndingAt(metricDate, backfillDays)[0];
                        const finalStatus = await MetricsDailyRunService.finalize(dateFrom, metricDate);
                        if (finalStatus === 'pending') {
                            resetIdleTimeout();
                            return;
                        }
                        if (finalStatus === 'failed') {
                            console.error(`[WORKER] A coleta de ${metricDate} terminou com snapshots em falha.`);
                            await exitWorker(1);
                        }
                    }

                    console.log("[WORKER] Filas sem jobs aguardando, atrasados ou ativos por 30s. Encerrando worker.");
                    await exitWorker(0);
                }

                if (isRobotDailyRun) await RobotRunService.heartbeat();
                resetIdleTimeout();
            } catch (error: any) {
                if (heartbeatInterval) clearInterval(heartbeatInterval);
                if (isRobotDailyRun) await RobotRunService.markFailed(error);
                console.error("[WORKER] Erro ao verificar estado das filas:", error.message);
                await exitWorker(1);
            }
        }, 30000);
    };

    if (clientWorker) clientWorker.on("completed", () => resetIdleTimeout());
    if (performanceWorker) performanceWorker.on("completed", () => resetIdleTimeout());
    if (pricingWorker) pricingWorker.on("completed", () => resetIdleTimeout());
    if (pricingImportWorker) pricingImportWorker.on("completed", () => resetIdleTimeout());
    if (metricsDailyWorker) metricsDailyWorker.on("completed", () => resetIdleTimeout());
    if (healthWorker) healthWorker.on("completed", () => resetIdleTimeout());

    resetIdleTimeout();
}

runWorker().catch(async err => {
    console.error("[WORKER] Erro critico ao iniciar workers:", err);
    if (process.env.ROBOT_RUN_SOURCE) await RobotRunService.markFailed(err);
    await exitWorker(1);
});
