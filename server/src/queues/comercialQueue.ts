import { Queue } from "bullmq";
import { redisConnection } from "../config/redis";
import { scopedQueueName } from "./queueNames";

/** Sincronização do Comercial (DataCrazy, só leitura), uma vez por dia às 06:30 (24/11: o tempo real estourava o limite de 60/min). */
export const COMERCIAL_SYNC_QUEUE = scopedQueueName("comercial-sync-v1");
export const COMERCIAL_SYNC_SCHEDULER_ID = "comercial-sync-hourly-v1";
let queue: Queue | null = null;
export const getComercialSyncQueue = () => (queue ??= new Queue(COMERCIAL_SYNC_QUEUE, { connection: redisConnection }));

/** Registra a agenda: 06:30 todo dia, horário de São Paulo. Idempotente (o mesmo id troca o horário antigo). */
export async function registerComercialSchedule() {
    await getComercialSyncQueue().upsertJobScheduler(COMERCIAL_SYNC_SCHEDULER_ID, { pattern: "30 6 * * *", tz: "America/Sao_Paulo" },
        { name: "comercial-sync", data: {}, opts: { attempts: 1, removeOnComplete: 50, removeOnFail: 50 } });
}

/** Rodadas da Operação SDR pedidas pelo botão Atualizar: o worker processa na hora (sem Mac). */
export const SDR_ROUND_QUEUE = scopedQueueName("comercial-sdr-round-v1");
let sdrQueue: Queue | null = null;
export const getSdrRoundQueue = () => (sdrQueue ??= new Queue(SDR_ROUND_QUEUE, { connection: redisConnection }));

/** Rotinas da Operação SDR (24/11). As que consultavam o DataCrazy em tempo real (monitor e leads novos) seguem desligadas pela variável.
 *  Ficam: agenda (lê o banco do painel), IA (reserva do aviso do DataCrazy, no horário da aba IA) e a cadência (só na faixa dos lotes). Idempotente. */
export async function registerSdrMonitorSchedule() {
    const q = getSdrRoundQueue();
    // Monitor (10 min) e leads novos (30 s) seguem agendados como antes, mas desligados pela variável SDR_MONITOR_ENABLED desde 09/11.
    await q.upsertJobScheduler("sdr-monitor-v1", { pattern: "*/10 7-19 * * 1-6", tz: "America/Sao_Paulo" },
        { name: "sdr-monitor", data: {}, opts: { attempts: 1, removeOnComplete: 50, removeOnFail: 50 } });
    await q.upsertJobScheduler("sdr-novos-v1", { every: 30_000 },
        { name: "sdr-novos", data: {}, opts: { attempts: 1, removeOnComplete: 20, removeOnFail: 20 } });
    await q.upsertJobScheduler("sdr-fecha-dia-v1", { pattern: "10 19 * * 1-5", tz: "America/Sao_Paulo" },
        { name: "sdr-fecha-dia", data: {}, opts: { attempts: 1, removeOnComplete: 10, removeOnFail: 10 } });
    // IA: quem dispara é o aviso do WhatsApp (webhook). Esta rodada é a reserva (aviso perdido, reinício do servidor): a cada 3 min,
    // e só lê o DataCrazy com a IA ligada e dentro do horário da aba IA (padrão 8h–20h, seg–sáb).
    await q.upsertJobScheduler("sdr-ia-v1", { pattern: "*/3 * * * *", tz: "America/Sao_Paulo" },
        { name: "sdr-ia", data: {}, opts: { attempts: 1, removeOnComplete: 10, removeOnFail: 10 } });
    // Agenda de ligações: avisos de 30 e 5 min a partir do banco do painel; só fala com o WhatsApp quando há aviso a mandar.
    await q.upsertJobScheduler("sdr-agenda-v1", { pattern: "* * * * *", tz: "America/Sao_Paulo" },
        { name: "sdr-agenda", data: {}, opts: { attempts: 1, removeOnComplete: 10, removeOnFail: 10 } });
    // Robô da cadência D1-D7 e convite da aula (quarta 12:30): só na faixa dos lotes, 10h às 15h55, dias úteis.
    // Cadência por trilha: a cada 15 min confere quem saiu e manda o passo que venceu (só com as trilhas ligadas).
    await q.upsertJobScheduler("sdr-trilhas-v1", { pattern: "*/15 * * * *", tz: "America/Sao_Paulo" },
        { name: "sdr-trilhas", data: {}, opts: { attempts: 1, removeOnComplete: 10, removeOnFail: 10 } });
    // Lista dos leads de R$ 30 mil+ que chegaram fora do horário de ligar (seg a sex, 08h15).
    await q.upsertJobScheduler("sdr-alerta-lista-v1", { pattern: "15 8 * * 1-5", tz: "America/Sao_Paulo" },
        { name: "sdr-alerta-lista", data: {}, opts: { attempts: 1, removeOnComplete: 10, removeOnFail: 10 } });
    await q.upsertJobScheduler("sdr-cadencia-v1", { pattern: "*/5 7-20 * * 1-5", tz: "America/Sao_Paulo" },
        { name: "sdr-cadencia", data: {}, opts: { attempts: 1, removeOnComplete: 20, removeOnFail: 20 } });
    // Aprendizado semanal desativado (fora do foco): remove o agendamento antigo.
    await q.removeJobScheduler("sdr-learning-v1").catch(() => undefined);
}
