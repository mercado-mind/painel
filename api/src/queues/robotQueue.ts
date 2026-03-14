import { Queue } from "bullmq";
import { redisConnection } from "../config/redis";

// Fila para auditoria geral do cliente (Moderação, Preços, etc)
export const clientQueue = new Queue('client-audit-queue', {
    connection: redisConnection,
    defaultJobOptions: {
        attempts: 3,
        backoff: {
            type: 'exponential',
            delay: 5000,
        },
        removeOnComplete: true,
    }
});

// Fila para processar lotes de performance (Saúde dos anúncios em massa)
export const performanceBatchQueue = new Queue('performance-batch-queue', {
    connection: redisConnection,
    defaultJobOptions: {
        attempts: 2,
        backoff: {
            type: 'fixed',
            delay: 10000,
        },
        removeOnComplete: true,
    }
});
