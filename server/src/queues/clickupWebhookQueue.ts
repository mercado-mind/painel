import { Queue } from "bullmq";
import { redisConnection } from "../config/redis";
import { scopedQueueName } from "./queueNames";

export const CLICKUP_WEBHOOK_QUEUE = scopedQueueName("clickup-webhook-v1-queue");

let queue: Queue | undefined;

export function getClickUpWebhookQueue(): Queue {
    if (!queue) {
        queue = new Queue(CLICKUP_WEBHOOK_QUEUE, {
            connection: redisConnection,
            defaultJobOptions: {
                attempts: 5,
                backoff: { type: "exponential", delay: 5_000 },
                removeOnComplete: { age: 24 * 60 * 60, count: 5_000 },
                removeOnFail: { age: 7 * 24 * 60 * 60, count: 5_000 },
            },
        });
    }
    return queue;
}
