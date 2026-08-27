import { Queue } from "bullmq";
import { redisConnection } from "../config/redis";

let _clientQueue: Queue | null = null;
let _performanceBatchQueue: Queue | null = null;
let _listingSyncQueue: Queue | null = null;

/**
 * Fila de sincronização completa de anúncios.
 * Mantém o processamento pesado fora da requisição da Vercel.
 */
export const getListingSyncQueue = () => {
    if (!_listingSyncQueue) {
        _listingSyncQueue = new Queue('listing-sync-queue', {
            connection: redisConnection,
            defaultJobOptions: {
                attempts: 5,
                backoff: {
                    type: 'exponential',
                    delay: 5000,
                },
                removeOnComplete: {
                    age: 60 * 60,
                    count: 500,
                },
                removeOnFail: {
                    age: 24 * 60 * 60,
                    count: 1000,
                },
            }
        });
    }
    return _listingSyncQueue;
};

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
        _performanceBatchQueue = new Queue('performance-batch-queue', {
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
        _pricingQueue = new Queue('pricing-batch-queue', {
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
        _pricingImportQueue = new Queue('pricing-import-queue', {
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
