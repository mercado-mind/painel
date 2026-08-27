import axios from 'axios';
import Bottleneck from 'bottleneck';
import axiosRetry from 'axios-retry';
import { attachAxiosObservability } from '../utils/observability';

// O mesmo Client ID é compartilhado por Vercel e workers. Quando Redis está
// configurado, todas as instâncias usam o mesmo limitador distribuído.
const hasDistributedLimiter = Boolean(process.env.REDIS_HOST);
const limiter = new Bottleneck({
    id: `meli-api-${process.env.ML_CLIENT_ID || 'default'}`,
    datastore: hasDistributedLimiter ? 'ioredis' : 'local',
    clearDatastore: false,
    clientOptions: hasDistributedLimiter ? {
        host: process.env.REDIS_HOST,
        port: Number(process.env.REDIS_PORT) || 6379,
        username: process.env.REDIS_USERNAME || 'default',
        password: process.env.REDIS_PASSWORD,
        tls: process.env.REDIS_TLS === 'true' ? {} : undefined,
        maxRetriesPerRequest: null,
    } : undefined,
    maxConcurrent: 2,
    minTime: 500,
});

console.log(`[MLApiClient] Rate limiter ${hasDistributedLimiter ? 'distribuído (Redis)' : 'local (fallback)'} ativo.`);

// Tratamento de Eventos do Bottleneck para Log
limiter.on("error", (err) => {
    console.error("[MLApiClient] Erro no Bottleneck de requisições ML:", err);
});

// --- CLIENTE AXIOS BASE ---
const mlClient = axios.create({
    baseURL: 'https://api.mercadolibre.com',
    timeout: 15000 // 15s timeout
});

// --- CONFIGURAÇÃO DE RETRY (AUTO-RETENTATIVA) ---
// Se tomarmos um erro de rede, 5xx ou o temido 429 (Rate Limit)...
axiosRetry(mlClient, {
    retries: 3, // Tenta até 3 vezes antes de jogar o erro pra frente
    retryCondition: (error) => {
        // Tenta de novo se for erro de rede (sem resposta), Erro no Servidor (5xx) ou Rate Limit (429)
        const isNetworkError = !error.response;
        const isRateLimit = error.response?.status === 429;
        const isServerError = error.response?.status ? error.response.status >= 500 : false;
        
        if (isRateLimit) console.warn("[MLApiClient] ⚠️ Rate Limit MBL (429) batido! Sistema vai pausar e tentar de novo.");
        
        return isNetworkError || isRateLimit || isServerError;
    },
    // Respeita Retry-After e adiciona jitter para evitar que todas as instâncias
    // refaçam a chamada no mesmo milissegundo.
    retryDelay: (retryCount, error) => {
        const retryAfterHeader = error.response?.headers?.['retry-after'];
        const retryAfterSeconds = Number(retryAfterHeader);
        const serverDelay = Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0
            ? retryAfterSeconds * 1000
            : 0;
        const exponentialDelay = axiosRetry.exponentialDelay(retryCount, error);
        const jitter = Math.floor(Math.random() * 750);
        return Math.max(serverDelay, exponentialDelay) + jitter;
    }
});

// Toda chamada que passa pelo cliente central agora gera telemetria estruturada.
attachAxiosObservability(mlClient, 'mercadolivre');

/**
 * Cliente Wrapper para chamadas ao Mercado Livre.
 * TODAS e quaisquer consultas para a API do ML devem passar por ele usando `.schedule`.
 * Isso garante que passaremos pela Fila (Bottleneck) + Auto-Retentativa (Axios-Retry).
 */
export const MLApiClient = {
    /**
     * Faz um requisição GET "estrangulada" (throttled) via Bottleneck.
     */
    get: async (url: string, config?: any) => {
        return limiter.schedule(() => mlClient.get(url, config));
    },

    /**
     * Faz um requisição POST "estrangulada" (throttled) via Bottleneck.
     */
    post: async (url: string, data?: any, config?: any) => {
        return limiter.schedule(() => mlClient.post(url, data, config));
    },

    /**
     * Faz um requisição PUT "estrangulada" (throttled) via Bottleneck.
     */
    put: async (url: string, data?: any, config?: any) => {
        return limiter.schedule(() => mlClient.put(url, data, config));
    },

    /**
     * Faz um requisição DELETE "estrangulada" (throttled) via Bottleneck.
     */
    delete: async (url: string, config?: any) => {
        return limiter.schedule(() => mlClient.delete(url, config));
    }
};
