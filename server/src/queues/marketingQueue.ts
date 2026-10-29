import type { Queue } from "bullmq";
import { scopedQueueName } from "./queueNames";

/** Marketing: buscas na Meta (Ads/Instagram) e no DataCrazy feitas só pelo worker do Railway. */
export const MARKETING_FILL_QUEUE = scopedQueueName("marketing-fill-v1");
export type MarketingFillKind = "meta" | "instagram" | "crm" | "funds" | "igaccount";
export type MarketingFillJob = { kind: MarketingFillKind; since?: string; until?: string; force?: boolean };
let queue: Queue | null = null;
/** Carrega o Redis só quando precisa enfileirar (não abre conexão em testes nem no import). */
export async function getMarketingFillQueue(): Promise<Queue> {
    if (queue) return queue;
    const [{ Queue: BullQueue }, { redisConnection }] = await Promise.all([import("bullmq"), import("../config/redis")]);
    return (queue = new BullQueue(MARKETING_FILL_QUEUE, { connection: redisConnection }));
}

/** Vercel (API) só enfileira; quem chama as APIs externas é o worker. Testes e o próprio worker chamam direto. */
export const marketingQueueMode = () => process.env.NODE_ENV !== "test" && !process.env.WORKER_TYPE && process.env.MARKETING_FETCH_MODE !== "direct";
export const QUEUED_WARNING = "Buscando dados novos em segundo plano; a tela atualiza sozinha em 1 a 2 minutos.";

/** ID do pedido na fila. O BullMQ recusa ":" em IDs próprios ("Custom Id cannot contain :"). */
export const marketingJobId = (job: MarketingFillJob) => ["mkt", job.kind, job.since || "x", job.until || "x", job.force ? "force" : "fill"].join("_");

/** Enfileira uma busca (mesma busca pendente não duplica). */
export async function enqueueMarketingFill(job: MarketingFillJob) {
    const jobId = marketingJobId(job);
    await (await getMarketingFillQueue()).add(`marketing-${job.kind}`, job, { jobId, removeOnComplete: true, removeOnFail: true, attempts: 1 });
}
