import axios, { AxiosInstance } from 'axios';
import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import { NextFunction, Request, Response } from 'express';
import { logStructuredEvent, sanitizeLogContext } from './logger';

export type RequestContext = {
    request_id: string;
    owner_id?: string | null;
    user_id?: string | null;
    route?: string;
    method?: string;
    operation_id?: string | null;
    operation_type?: string | null;
    execution_class?: string | null;
    priority?: string | null;
    estimated_requests?: number | null;
    estimated_duration_ms?: number | null;
    actual_requests?: number;
    gateway_bucket?: string | null;
    gateway_wait_ms?: number | null;
    gateway_cooldown_applied?: boolean;
    gateway_priority?: string | null;
    gateway_lane?: string | null;
    gateway_original_rank?: number | null;
    gateway_effective_rank?: number | null;
    gateway_promoted?: boolean;
};

const requestStorage = new AsyncLocalStorage<RequestContext>();
const attachedClients = new WeakSet<object>();
const pendingPersistence = new Set<Promise<void>>();
let defaultAxiosInstalled = false;

function enqueuePersistence(operation: Promise<void>) {
    pendingPersistence.add(operation);
    void operation.finally(() => pendingPersistence.delete(operation));
}

/** Aguarda eventos outbound ainda em gravação antes de encerrar workers efêmeros. */
export async function flushObservability(): Promise<void> {
    while (pendingPersistence.size > 0) {
        await Promise.allSettled(Array.from(pendingPersistence));
    }
}

function safeString(value: unknown): string | undefined {
    if (value === null || value === undefined) return undefined;
    const text = String(value).trim();
    return text || undefined;
}

function extractOwnerId(req: Request): string | null {
    return safeString(
        (req.body as any)?.owner_id ||
        (req.body as any)?.ownerId ||
        (req.query as any)?.owner_id ||
        (req.query as any)?.ownerId ||
        (req.params as any)?.owner_id ||
        (req.params as any)?.ownerId
    ) || null;
}

export function getObservabilityContext(): RequestContext | undefined {
    return requestStorage.getStore();
}

export function enrichObservabilityContext(values: Partial<RequestContext>) {
    const store = requestStorage.getStore();
    if (!store) return;
    Object.assign(store, values);
}

export function runWithObservabilityContext<T>(
    context: RequestContext,
    work: () => Promise<T>,
): Promise<T> {
    return requestStorage.run(context, work);
}

export function incrementOperationRequestCount(): number | undefined {
    const store = requestStorage.getStore();
    if (!store?.operation_id) return undefined;
    store.actual_requests = (store.actual_requests || 0) + 1;
    return store.actual_requests;
}

export function recordGatewayDecision(values: {
    bucket: string;
    waitMs: number;
    cooldownApplied?: boolean;
    priority?: string;
    lane?: string;
    originalRank?: number;
    effectiveRank?: number;
    promoted?: boolean;
}) {
    enrichObservabilityContext({
        gateway_bucket: values.bucket,
        gateway_wait_ms: values.waitMs,
        gateway_cooldown_applied: values.cooldownApplied || false,
        gateway_priority: values.priority || null,
        gateway_lane: values.lane || null,
        gateway_original_rank: values.originalRank ?? null,
        gateway_effective_rank: values.effectiveRank ?? null,
        gateway_promoted: values.promoted || false,
    });
}

function stripQuery(url: string): string {
    return url.split('?')[0] || url;
}

function resolveUrl(config: any): string {
    const url = config?.url || '';
    const baseURL = config?.baseURL || '';

    try {
        return new URL(url, baseURL || undefined).toString();
    } catch {
        if (!baseURL) return String(url);
        return `${String(baseURL).replace(/\/$/, '')}/${String(url).replace(/^\//, '')}`;
    }
}

function sanitizeUrl(rawUrl: string): string {
    try {
        const parsed = new URL(rawUrl);
        const sensitive = /(authorization|access[_-]?token|refresh[_-]?token|client[_-]?secret|password|cookie|api[_-]?key|apikey|secret|code|jwt)/i;
        for (const key of Array.from(parsed.searchParams.keys())) {
            if (sensitive.test(key)) parsed.searchParams.set(key, '[REDACTED]');
        }
        return parsed.toString();
    } catch {
        return rawUrl
            .replace(/(access_token|refresh_token|client_secret|password|apikey|api_key|code)=([^&\s]+)/gi, '$1=[REDACTED]')
            .replace(/Bearer\s+[A-Za-z0-9._\-]+/gi, 'Bearer [REDACTED]');
    }
}

function normalizeEndpoint(rawUrl: string): string {
    try {
        const parsed = new URL(rawUrl, 'https://placeholder.local');
        let pathname = parsed.pathname
            .replace(/MLB\d+/gi, ':item_id')
            .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/gi, ':uuid')
            .replace(/\/\d{6,}(?=\/|$)/g, '/:id');

        const keys = Array.from(new Set(Array.from(parsed.searchParams.keys()))).sort();
        return keys.length ? `${pathname}?${keys.join('&')}` : pathname;
    } catch {
        return stripQuery(rawUrl)
            .replace(/MLB\d+/gi, ':item_id')
            .replace(/\/\d{6,}(?=\/|$)/g, '/:id');
    }
}

function inferProvider(rawUrl: string): string {
    const value = rawUrl.toLowerCase();
    if (value.includes('mercadolibre.com')) return 'mercadolivre';
    if (value.includes('mercadopago.com')) return 'mercadopago';
    if (value.includes('clickup.com')) return 'clickup';
    if (value.includes('asaas.com')) return 'asaas';
    if (value.includes('supabase.co')) return 'supabase';
    if (value.includes('canva.com')) return 'canva';
    if (value.includes('openai.com')) return 'openai';
    if (value.includes('hotmart.com')) return 'hotmart';
    return 'external';
}

function inferArea(pathOrUrl: string): string {
    const value = pathOrUrl.toLowerCase();

    if (value.includes('/shipping_options/free') || value.includes('/listing_prices') || /\/items\/[^/]+\/prices/.test(value) || value.includes('/ml/prices') || value.includes('/ml/price/') || value.includes('/ml/pricing')) return 'pricing';
    if (value.includes('/advertising/')) return 'ads';
    if (value.includes('/billing/') || value.includes('/orders/') || value.includes('/orders?') || value.includes('/items_visits') || value.includes('/shipments/') || value.includes('/payments/') || value.includes('/ml/metrics')) return 'metrics';
    if (value.includes('/seller-promotions') || value.includes('/ml/promotions')) return 'promotions';
    if (value.includes('/catalog/charts') || value.includes('technical_specs') || value.includes('/ml/size-grids') || value.includes('/charts/technical-sheet')) return 'size_grid';
    if (value.includes('/moderations/') || value.includes('/price_to_win') || value.includes('/performance') || value.includes('/purchase_experience') || value.includes('/ml/robot')) return 'robot';
    if (value.includes('/pictures/') || value.includes('/domain_discovery/') || value.includes('/categories') || value.includes('/ml/listings') || value.includes('/ml/sku')) return 'listings';
    if (value.includes('/oauth/') || value.includes('/users/me') || value.includes('/auth/')) return 'auth';
    if (value.includes('/flex/') || value.includes('/shipping-modes')) return 'logistics';
    if (value.includes('/clickup')) return 'clickup';
    if (value.includes('/market-research')) return 'market_research';
    if (value.includes('/asaas')) return 'billing';
    if (value.includes('/webhook')) return 'webhooks';
    if (value.includes('/canva')) return 'canva';
    if (value.includes('/ia')) return 'ai';
    if (value.includes('/plans-action')) return 'plans';
    if (value.includes('/support')) return 'support';
    if (value.includes('/white-label')) return 'white_label';
    if (value.includes('/license')) return 'licenses';
    if (value.includes('/announcement')) return 'announcements';
    if (value.includes('/client-onboarding')) return 'onboarding';
    if (value.includes('/items/') || value.includes('/items?')) return 'listings';
    return 'system';
}

function safeErrorPayload(error: any) {
    const data = error?.response?.data;
    if (data === undefined) return undefined;
    return sanitizeLogContext(data);
}

async function persistOutbound(config: any, statusCode: number | null, durationMs: number, error?: any, providerOverride?: string) {
    const rawUrl = resolveUrl(config);
    const safeUrl = sanitizeUrl(rawUrl);
    const provider = providerOverride || inferProvider(rawUrl);
    const area = inferArea(rawUrl);
    const current = getObservabilityContext();
    const method = String(config?.method || 'GET').toUpperCase();
    const success = statusCode !== null && statusCode >= 200 && statusCode < 400;
    const level = success ? 'info' : (statusCode === 429 || (statusCode && statusCode >= 500) ? 'error' : 'warn');

    await logStructuredEvent(
        level,
        `[OUTBOUND] ${provider.toUpperCase()} ${method} ${normalizeEndpoint(rawUrl)} ${statusCode ?? 'NETWORK_ERROR'}`,
        {
            event_type: 'api_request',
            direction: 'outbound',
            provider,
            area,
            method,
            endpoint: normalizeEndpoint(rawUrl),
            url: safeUrl,
            status_code: statusCode,
            success,
            duration_ms: durationMs,
            request_id: current?.request_id || null,
            owner_id: current?.owner_id || null,
            user_id: current?.user_id || null,
            source_route: current?.route || null,
            operation_id: current?.operation_id || null,
            operation_type: current?.operation_type || null,
            execution_class: current?.execution_class || null,
            priority: current?.priority || null,
            estimated_requests: current?.estimated_requests ?? null,
            estimated_duration_ms: current?.estimated_duration_ms ?? null,
            actual_requests: current?.actual_requests ?? null,
            gateway_bucket: config?.__observability?.gateway_bucket || current?.gateway_bucket || null,
            gateway_wait_ms: config?.__observability?.gateway_wait_ms ?? current?.gateway_wait_ms ?? null,
            gateway_cooldown_applied: config?.__observability?.gateway_cooldown_applied ?? current?.gateway_cooldown_applied ?? false,
            gateway_priority: config?.__observability?.gateway_priority || current?.gateway_priority || null,
            gateway_lane: config?.__observability?.gateway_lane || current?.gateway_lane || null,
            gateway_original_rank: config?.__observability?.gateway_original_rank ?? current?.gateway_original_rank ?? null,
            gateway_effective_rank: config?.__observability?.gateway_effective_rank ?? current?.gateway_effective_rank ?? null,
            gateway_promoted: config?.__observability?.gateway_promoted ?? current?.gateway_promoted ?? false,
            error_code: error?.code || error?.response?.data?.error || error?.response?.data?.error_code || null,
            error_message: error?.response?.data?.message || error?.response?.data?.description || error?.message || null,
            response_excerpt: error ? safeErrorPayload(error) : undefined,
        },
        error?.stack
    );
}

export function attachAxiosObservability(client: AxiosInstance | typeof axios, providerOverride?: string) {
    if (attachedClients.has(client as object)) return;
    attachedClients.add(client as object);

    client.interceptors.request.use((config: any) => {
        const rawUrl = resolveUrl(config);
        const provider = providerOverride || inferProvider(rawUrl);
        if (provider === 'mercadolivre') {
            incrementOperationRequestCount();
        }
        config.__observability = {
            startedAt: Date.now(),
            gateway_bucket: config?.__gateway?.bucket || getObservabilityContext()?.gateway_bucket || null,
            gateway_wait_ms: config?.__gateway?.waitMs ?? getObservabilityContext()?.gateway_wait_ms ?? null,
            gateway_cooldown_applied: config?.__gateway?.cooldownApplied ?? getObservabilityContext()?.gateway_cooldown_applied ?? false,
            gateway_priority: config?.__gateway?.priority || getObservabilityContext()?.gateway_priority || null,
            gateway_lane: config?.__gateway?.lane || getObservabilityContext()?.gateway_lane || null,
            gateway_original_rank: config?.__gateway?.originalRank ?? getObservabilityContext()?.gateway_original_rank ?? null,
            gateway_effective_rank: config?.__gateway?.effectiveRank ?? getObservabilityContext()?.gateway_effective_rank ?? null,
            gateway_promoted: config?.__gateway?.promoted ?? getObservabilityContext()?.gateway_promoted ?? false,
        };
        return config;
    });

    client.interceptors.response.use(
        (response: any) => {
            const startedAt = response.config?.__observability?.startedAt || Date.now();
            const durationMs = Math.max(0, Date.now() - startedAt);
            enqueuePersistence(persistOutbound(response.config, response.status ?? null, durationMs, undefined, providerOverride));
            return response;
        },
        (error: any) => {
            const config = error?.config || {};
            const startedAt = config?.__observability?.startedAt || Date.now();
            const durationMs = Math.max(0, Date.now() - startedAt);
            enqueuePersistence(persistOutbound(config, error?.response?.status ?? null, durationMs, error, providerOverride));
            return Promise.reject(error);
        }
    );
}

/** Captura todo axios direto usado pelo backend (ML, ClickUp, Asaas etc.). */
export function installAxiosObservability() {
    if (defaultAxiosInstalled) return;
    defaultAxiosInstalled = true;
    attachAxiosObservability(axios);
}

/**
 * Middleware de entrada. Correlaciona uma requisição do painel com todas as
 * chamadas externas disparadas durante aquela execução via AsyncLocalStorage.
 */
export function observabilityMiddleware(req: Request, res: Response, next: NextFunction) {
    const requestId = safeString(req.headers['x-request-id']) || randomUUID();
    const route = stripQuery(req.originalUrl || req.url || req.path);
    const startedAt = Date.now();

    const context: RequestContext = {
        request_id: requestId,
        owner_id: extractOwnerId(req),
        route,
        method: req.method,
    };

    requestStorage.run(context, () => {
        res.setHeader('x-request-id', requestId);

        res.on('finish', () => {
            // Evita que a própria tela de logs gere um volume infinito de logs.
            if (route.startsWith('/api/logs') || route.startsWith('/logs') || route.includes('health-check') || route.endsWith('/status')) return;

            const durationMs = Math.max(0, Date.now() - startedAt);
            const success = res.statusCode < 400;
            const level = success ? 'info' : (res.statusCode >= 500 || res.statusCode === 429 ? 'error' : 'warn');

            void logStructuredEvent(
                level,
                `[INBOUND] ${req.method} ${route} ${res.statusCode}`,
                {
                    event_type: 'backend_request',
                    direction: 'inbound',
                    provider: 'backend',
                    area: inferArea(route),
                    method: req.method,
                    endpoint: normalizeEndpoint(route),
                    status_code: res.statusCode,
                    success,
                    duration_ms: durationMs,
                    request_id: requestId,
                    owner_id: context.owner_id || null,
                    user_id: context.user_id || null,
                    operation_id: context.operation_id || null,
                    operation_type: context.operation_type || null,
                    execution_class: context.execution_class || null,
                    priority: context.priority || null,
                    estimated_requests: context.estimated_requests ?? null,
                    estimated_duration_ms: context.estimated_duration_ms ?? null,
                    actual_requests: context.actual_requests ?? null,
                }
            );
        });

        next();
    });
}
