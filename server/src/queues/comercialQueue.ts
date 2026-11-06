import { Queue } from "bullmq";
import { redisConnection } from "../config/redis";
import { scopedQueueName } from "./queueNames";

/** Sincronização do Comercial (DataCrazy, só leitura), de hora em hora. */
export const COMERCIAL_SYNC_QUEUE = scopedQueueName("comercial-sync-v1");
export const COMERCIAL_SYNC_SCHEDULER_ID = "comercial-sync-hourly-v1";
let queue: Queue | null = null;
export const getComercialSyncQueue = () => (queue ??= new Queue(COMERCIAL_SYNC_QUEUE, { connection: redisConnection }));

/** Registra a agenda: minuto 7 de cada hora, horário de São Paulo. Idempotente. */
export async function registerComercialSchedule() {
    await getComercialSyncQueue().upsertJobScheduler(COMERCIAL_SYNC_SCHEDULER_ID, { pattern: "7 * * * *", tz: "America/Sao_Paulo" },
        { name: "comercial-sync", data: {}, opts: { attempts: 1, removeOnComplete: 50, removeOnFail: 50 } });
}

/** Rodadas da Operação SDR pedidas pelo botão Atualizar: o worker processa na hora (sem Mac). */
export const SDR_ROUND_QUEUE = scopedQueueName("comercial-sdr-round-v1");
let sdrQueue: Queue | null = null;
export const getSdrRoundQueue = () => (sdrQueue ??= new Queue(SDR_ROUND_QUEUE, { connection: redisConnection }));

/** Monitor da Operação SDR: a cada 10 min, de 7h às 19h, segunda a sábado (horário de São Paulo). Idempotente. */
export async function registerSdrMonitorSchedule() {
    await getSdrRoundQueue().upsertJobScheduler("sdr-monitor-v1", { pattern: "*/10 7-19 * * 1-6", tz: "America/Sao_Paulo" },
        { name: "sdr-monitor", data: {}, opts: { attempts: 1, removeOnComplete: 50, removeOnFail: 50 } });
    // "Acabou de chegar": leads das últimas 24 h e o primeiro contato, a cada 2 min das 7h às 22h, todos os dias.
    await getSdrRoundQueue().upsertJobScheduler("sdr-novos-v1", { pattern: "*/2 7-22 * * *", tz: "America/Sao_Paulo" },
        { name: "sdr-novos", data: {}, opts: { attempts: 1, removeOnComplete: 20, removeOnFail: 20 } });
    // Agenda de ligações: lembretes (30 min, 5 min, "já tô te ligando") e horários escolhidos pelos botões, a cada minuto, 7h às 19h, seg a sáb.
    await getSdrRoundQueue().upsertJobScheduler("sdr-agenda-v1", { pattern: "* 7-19 * * 1-6", tz: "America/Sao_Paulo" },
        { name: "sdr-agenda", data: {}, opts: { attempts: 1, removeOnComplete: 10, removeOnFail: 10 } });
    // Aprendizado semanal: sexta às 17h.
    await getSdrRoundQueue().upsertJobScheduler("sdr-learning-v1", { pattern: "0 17 * * 5", tz: "America/Sao_Paulo" },
        { name: "sdr-learning", data: {}, opts: { attempts: 1, removeOnComplete: 20, removeOnFail: 20 } });
}
