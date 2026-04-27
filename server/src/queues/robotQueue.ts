import { Queue } from "bullmq";
import { redisConnection } from "../config/redis";

let _clientQueue: Queue | null = null;
let _performanceBatchQueue: Queue | null = null;

/**
 * Retorna a fila de auditoria de clientes.
 * A conexão com o Redis só é aberta na primeira vez que esta função é chamada.
 */
export const getClientQueue = () => {
    if (!_clientQueue) {
        _clientQueue = new Queue('client-audit-queue', {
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
    }
    return _clientQueue;
};

/**
 * Retorna a fila de lotes de performance.
 * A conexão com o Redis só é aberta na primeira vez que esta função é chamada.
 */
export const getPerformanceBatchQueue = () => {
    if (!_performanceBatchQueue) {
        _performanceBatchQueue = new Queue('performance-batch-queue', {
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
    }
    return _performanceBatchQueue;
};

let _pricingQueue: Queue | null = null;

/**
 * Retorna a fila de recalculo de preços.
 */
export const getPricingQueue = () => {
    if (!_pricingQueue) {
        _pricingQueue = new Queue('pricing-batch-queue', {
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
    }
    return _pricingQueue;
};
