import { Queue } from "bullmq";
import { redisConnection } from "../config/redis";
import { scopedQueueName } from "./queueNames";

/** Coletor do Agente de Publicidade: 10h40 de São Paulo (depois do commerce-daily das 10h27 e do Ads do ML, que fecha às 10h). */
export const ADS_AGENT_QUEUE = scopedQueueName("ads-agent-collector-v1");
export const ADS_AGENT_SCHEDULER_ID = "ads-agent-collector-1040-v1";
let queue: Queue | null = null;
export const getAdsAgentQueue = () => (queue ??= new Queue(ADS_AGENT_QUEUE, { connection: redisConnection }));

/** Idempotente. Ligado: registra a agenda. Desligado: remove a agenda (não fica nada rodando). */
export async function syncAdsAgentSchedule(enabled: boolean) {
    const q = getAdsAgentQueue();
    if (!enabled) {
        await q.removeJobScheduler(ADS_AGENT_SCHEDULER_ID).catch(() => undefined);
        return;
    }
    await q.upsertJobScheduler(ADS_AGENT_SCHEDULER_ID, { pattern: "40 10 * * *", tz: "America/Sao_Paulo" },
        { name: "ads-agent-collect", data: {}, opts: { attempts: 1, removeOnComplete: 30, removeOnFail: 30 } });
}
