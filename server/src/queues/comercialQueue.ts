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
    // "Acabou de chegar": leads das últimas 24 h e o primeiro contato, a cada 30 s, o dia todo (a tela confere o pulso a cada 4 s).
    await getSdrRoundQueue().upsertJobScheduler("sdr-novos-v1", { every: 30_000 },
        { name: "sdr-novos", data: {}, opts: { attempts: 1, removeOnComplete: 20, removeOnFail: 20 } });
    // Agenda de ligações: lembretes (30 min, 5 min, "já tô te ligando") e horários escolhidos pelos botões, a cada minuto, o dia todo (o horário que o lead escolhe pode chegar à noite ou no fim de semana).
    await getSdrRoundQueue().upsertJobScheduler("sdr-fecha-dia-v1", { pattern: "10 19 * * 1-5", tz: "America/Sao_Paulo" },
        { name: "sdr-fecha-dia", data: {}, opts: { attempts: 1, removeOnComplete: 10, removeOnFail: 10 } });
    await getSdrRoundQueue().upsertJobScheduler("sdr-ia-v1", { pattern: "* * * * *", tz: "America/Sao_Paulo" },
        { name: "sdr-ia", data: {}, opts: { attempts: 1, removeOnComplete: 10, removeOnFail: 10 } });
    await getSdrRoundQueue().upsertJobScheduler("sdr-agenda-v1", { pattern: "* * * * *", tz: "America/Sao_Paulo" },
        { name: "sdr-agenda", data: {}, opts: { attempts: 1, removeOnComplete: 10, removeOnFail: 10 } });
    // Robô da cadência D1-D7: confere a cada 5 min se há janela de entrada aberta (a regra de horário e o modo ficam nas Configurações da aba Cadência).
    await getSdrRoundQueue().upsertJobScheduler("sdr-cadencia-v1", { pattern: "*/5 * * * 1-5", tz: "America/Sao_Paulo" },
        { name: "sdr-cadencia", data: {}, opts: { attempts: 1, removeOnComplete: 20, removeOnFail: 20 } });
    // Aprendizado semanal desativado (fora do foco): remove o agendamento antigo.
    await getSdrRoundQueue().removeJobScheduler("sdr-learning-v1").catch(() => undefined);
}

/** WhatsApp em grupos (Evolution): envia a fila a cada 30 s e sincroniza os grupos de hora em hora. Idempotente. */
export const WHATSAPP_GRUPOS_QUEUE = scopedQueueName("whatsapp-grupos-v1");
let waQueue: Queue | null = null;
export const getWhatsappGruposQueue = () => (waQueue ??= new Queue(WHATSAPP_GRUPOS_QUEUE, { connection: redisConnection }));
export async function registerWhatsappGruposSchedule() {
    await getWhatsappGruposQueue().upsertJobScheduler("wa-envio-v1", { every: 30_000 },
        { name: "wa-envio", data: {}, opts: { attempts: 1, removeOnComplete: 20, removeOnFail: 20 } });
    await getWhatsappGruposQueue().upsertJobScheduler("wa-grupos-v1", { pattern: "13 * * * *", tz: "America/Sao_Paulo" },
        { name: "wa-grupos", data: {}, opts: { attempts: 1, removeOnComplete: 10, removeOnFail: 10 } });
    await getWhatsappGruposQueue().add("wa-grupos", {}, { removeOnComplete: 10, removeOnFail: 10 });
}
