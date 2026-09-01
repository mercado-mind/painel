import { Queue } from "bullmq";
import { redisConnection } from "../config/redis";
import {
    CLIENT_AUDIT_QUEUE,
    PERFORMANCE_BATCH_QUEUE,
    PRICING_BATCH_QUEUE,
    PRICING_IMPORT_QUEUE,
} from "./queueNames";

let _clientQueue: Queue | null = null;
let _performanceBatchQueue: Queue | null = null;

/**
 * Retorna a fila de auditoria de clientes.
 * A conexão com o Redis só é aberta na primeira vez que esta função é chamada.
 */
export const getClientQueue = () => {
    if (!_clientQueue) {
        _clientQueue = new Queue(CLIENT_AUDIT_QUEUE, {
            connection: redisConnection,
            defaultJobOptions: {
                attempts: 3,
                backoff: {
                    type: 'exponential',
                    delay: 5000,
                },
                removeOnComplete: true,
                removeOnFail: {
                    age: 24 * 60 * 60,
                    count: 1000,
                },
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
        _performanceBatchQueue = new Queue(PERFORMANCE_BATCH_QUEUE, {
            connection: redisConnection,
            defaultJobOptions: {
                attempts: 2,
                backoff: {
                    type: 'fixed',
                    delay: 10000,
                },
                removeOnComplete: true,
                removeOnFail: {
                    age: 24 * 60 * 60,
                    count: 1000,
                },
            }
        });
    }
    return _performanceBatchQueue;
};

let _pricingQueue: Queue | null = null;
let _pricingImportQueue: Queue | null = null;

/**
 * Retorna a fila de recalculo de preços.
 */
export const getPricingQueue = () => {
    if (!_pricingQueue) {
        _pricingQueue = new Queue(PRICING_BATCH_QUEUE, {
            connection: redisConnection,
            defaultJobOptions: {
                attempts: 3,
                backoff: {
                    type: 'exponential',
                    delay: 5000,
                },
                removeOnComplete: true,
                removeOnFail: {
                    age: 24 * 60 * 60,
                    count: 1000,
                },
            }
        });
    }
    return _pricingQueue;
};

/**
 * Retorna a fila de importacao de precificacao via planilha.
 * Separada do recalculo para evitar concorrencia e facilitar evolucao futura.
 */
export const getPricingImportQueue = () => {
    if (!_pricingImportQueue) {
        _pricingImportQueue = new Queue(PRICING_IMPORT_QUEUE, {
            connection: redisConnection,
            defaultJobOptions: {
                attempts: 3,
                backoff: {
                    type: 'exponential',
                    delay: 5000,
                },
                removeOnComplete: true,
                removeOnFail: {
                    age: 24 * 60 * 60,
                    count: 1000,
                },
            }
        });
    }
    return _pricingImportQueue;
};
