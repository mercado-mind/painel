import axios from 'axios';
import Bottleneck from 'bottleneck';
import axiosRetry from 'axios-retry';
import { attachAxiosObservability } from '../utils/observability';
import { MLGateway } from '../ml/gateway/mlGateway';

// --- CONFIGURAÇÃO DO LIMITADOR (BOTTLENECK) ---
// O Vercel Serverless Functions pode criar "múltiplas instâncias" temporárias,
// mas para um MVP, a maioria das requisições vão bater no mesmo warm container durante um lote.
// Estamos configurando para respeitar um limite seguro do ML (ex: max 3 requests/seg)
const limiter = new Bottleneck({
    maxConcurrent: 3, // Máximo de 3 requisições simultâneas
    minTime: 0        // Espaçamento agora é coordenado globalmente pelo Gateway
});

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
        
        if (isRateLimit) console.warn("[MLApiClient] ⚠️ Rate Limit ML (429); Gateway aplicará cooldown global.");
        
        // 429 é coordenado pelo Gateway. Repeti-lo dentro do Axios furaria o
        // cooldown compartilhado e recriaria a rajada que queremos evitar.
        return isNetworkError || isServerError;
    },
    // Backoff Exponencial: 1a tent -> 1s | 2a -> 2s | 3a -> 4s
    retryDelay: (retryCount) => {
        return axiosRetry.exponentialDelay(retryCount);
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
        return MLGateway.execute({ bucket: 'global', work: (decision) => limiter.schedule(() => mlClient.get(url, {
            ...config,
            __gateway: decision,
        })) });
    },

    /**
     * Faz um requisição POST "estrangulada" (throttled) via Bottleneck.
     */
    post: async (url: string, data?: any, config?: any) => {
        return MLGateway.execute({ bucket: 'global', work: (decision) => limiter.schedule(() => mlClient.post(url, data, {
            ...config,
            __gateway: decision,
        })) });
    },

    /**
     * Faz um requisição PUT "estrangulada" (throttled) via Bottleneck.
     */
    put: async (url: string, data?: any, config?: any) => {
        return MLGateway.execute({ bucket: 'global', work: (decision) => limiter.schedule(() => mlClient.put(url, data, {
            ...config,
            __gateway: decision,
        })) });
    },

    /**
     * Faz um requisição DELETE "estrangulada" (throttled) via Bottleneck.
     */
    delete: async (url: string, config?: any) => {
        return MLGateway.execute({ bucket: 'global', work: (decision) => limiter.schedule(() => mlClient.delete(url, {
            ...config,
            __gateway: decision,
        })) });
    }
};
