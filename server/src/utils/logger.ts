import { supabase } from "../config/supabase";
import { randomUUID } from "node:crypto";

type LogLevel = 'info' | 'warn' | 'error' | 'critical';

// Mapeia para os níveis aceitos pela tabela system_logs
function mapLevel(level: LogLevel): string {
    if (level === 'warn') return 'warning';
    return level; // 'info' | 'error' | 'critical'
}

const SENSITIVE_KEY_PATTERN = /(authorization|access[_-]?token|refresh[_-]?token|client[_-]?secret|password|passwd|cookie|api[_-]?key|apikey|secret|jwt)/i;

/**
 * Sanitiza qualquer contexto antes de persistir logs.
 * Nunca devemos gravar tokens, senhas, cookies ou secrets no Supabase.
 */
export function sanitizeLogContext(value: any, depth = 0): any {
    if (value === null || value === undefined) return value;
    if (depth > 5) return '[MAX_DEPTH]';

    if (typeof value === 'string') {
        if (value.length > 1500) return `${value.slice(0, 1500)}...[TRUNCATED]`;
        return value
            .replace(/Bearer\s+[A-Za-z0-9._\-]+/gi, 'Bearer [REDACTED]')
            .replace(/APP_USR-[A-Za-z0-9._\-]+/gi, '[REDACTED_TOKEN]');
    }

    if (typeof value === 'number' || typeof value === 'boolean') return value;

    if (Array.isArray(value)) {
        return value.slice(0, 50).map((item) => sanitizeLogContext(item, depth + 1));
    }

    if (typeof value === 'object') {
        const result: Record<string, any> = {};
        for (const [key, nestedValue] of Object.entries(value)) {
            result[key] = SENSITIVE_KEY_PATTERN.test(key)
                ? '[REDACTED]'
                : sanitizeLogContext(nestedValue, depth + 1);
        }
        return result;
    }

    return String(value);
}

/** Requisição acima disso conta como lenta e é guardada mesmo sem erro. */
export const SLOW_REQUEST_MS = 5_000;

/**
 * Guardar no banco só o que serve depois (09/11/2026: os logs de toda requisição esgotaram a cota de disco
 * do banco de produção). system_logs: só erro. request_observations: erro, requisição lenta ou passo de
 * operação do robô (alimenta o relatório de operações do admin). Requisição normal que deu certo não é gravada.
 */
export function shouldPersistSystemLog(level: LogLevel, context: Record<string, any> = {}): boolean {
    if (context?.observability !== true) return true; // logSystemEvent já filtra (erros e eventos da lista)
    return level === 'error' || level === 'critical';
}

export function shouldPersistRequestObservation(level: LogLevel, context: Record<string, any> = {}): boolean {
    if (context?.observability !== true || !['api_request', 'backend_request'].includes(context?.event_type)) return false;
    if (level !== 'info' || context?.success === false) return true;
    if (context?.operation_id) return true;
    const duration = Number(context?.duration_ms);
    return Number.isFinite(duration) && duration >= SLOW_REQUEST_MS;
}

async function writeSystemLog(
    level: LogLevel,
    message: string,
    context: Record<string, any> = {},
    stack_trace?: string
) {
    try {
        const persistLog = shouldPersistSystemLog(level, context);
        const persistObservation = shouldPersistRequestObservation(level, context);
        if (!persistLog && !persistObservation) return;
        const sourceEventId = randomUUID();
        const sanitizedContext = sanitizeLogContext(context);
        const createdAt = new Date().toISOString();
        if (persistLog) {
            const { error } = await supabase
                .from('system_logs')
                .insert([{
                    id: sourceEventId,
                    level: mapLevel(level),
                    message,
                    context: sanitizedContext,
                    stack_trace: stack_trace || null,
                    created_at: createdAt,
                }]);

            if (error) {
                console.error("Critical error writing to system_logs:", error.message || error);
            }
        }

        if (persistObservation) {
            await persistRequestObservation({
                sourceEventId,
                createdAt,
                level: mapLevel(level),
                message,
                context: sanitizedContext,
            });
        }
    } catch (e: any) {
        console.error("Logger exception:", e?.message || e);
    }
}

type RequestObservationInput = {
    sourceEventId: string;
    createdAt: string;
    level: string;
    message: string;
    context: Record<string, any>;
};

function optionalNumber(value: unknown): number | null {
    if (value === null || value === undefined || value === '') return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
}

function optionalText(value: unknown): string | null {
    if (value === null || value === undefined) return null;
    const text = String(value).trim();
    return text || null;
}

async function persistRequestObservation(input: RequestObservationInput) {
    const ctx = input.context;
    try {
        const { error } = await supabase
            .from('request_observations')
            .upsert({
                source_event_id: input.sourceEventId,
                occurred_at: input.createdAt,
                level: input.level,
                message: input.message,
                event_type: ctx.event_type,
                direction: ctx.direction,
                provider: ctx.provider,
                area: optionalText(ctx.area),
                method: optionalText(ctx.method),
                endpoint: optionalText(ctx.endpoint),
                source_route: optionalText(ctx.source_route),
                request_id: optionalText(ctx.request_id),
                operation_id: optionalText(ctx.operation_id),
                operation_type: optionalText(ctx.operation_type),
                execution_class: optionalText(ctx.execution_class),
                priority: optionalText(ctx.priority),
                owner_id: optionalText(ctx.owner_id),
                user_id: optionalText(ctx.user_id),
                status_code: optionalNumber(ctx.status_code),
                success: typeof ctx.success === 'boolean' ? ctx.success : null,
                duration_ms: optionalNumber(ctx.duration_ms),
                estimated_requests: optionalNumber(ctx.estimated_requests),
                actual_requests: optionalNumber(ctx.actual_requests),
                estimated_duration_ms: optionalNumber(ctx.estimated_duration_ms),
                attempt: optionalNumber(ctx.attempt),
                error_code: optionalText(ctx.error_code),
                error_message: optionalText(ctx.error_message),
                url: optionalText(ctx.url),
                raw_context: ctx,
            }, {
                onConflict: 'source_event_id',
                ignoreDuplicates: true,
            });

        if (error) {
            console.error('Error writing request_observations:', error.message || error);
        }
    } catch (error: any) {
        console.error('Request observation persistence exception:', error?.message || error);
    }
}

/**
 * Logger histórico do sistema. Mantém a política de redução existente para
 * não mudar o comportamento das áreas que já utilizam logSystemEvent.
 */
export async function logSystemEvent(
    level: LogLevel,
    message: string,
    context: Record<string, any> = {},
    stack_trace?: string
) {
    // --- FILTRAGEM DE LOGS (Reduction) ---

    // 1. Ignorar erros 404 específicos solicitados pelo usuário
    if (message.includes('/api/plans/client-kpis') && (message.includes('404') || level === 'error')) {
        return;
    }

    // 2. Regra de retenção histórica:
    // - Sempre logar erros (error/critical)
    // - Para info/warn: Logar apenas eventos explícitos já existentes.
    const isError = level === 'error' || level === 'critical';
    const isWhitelistedInfo =
        message.includes('Cadastro concluído') ||
        message.includes('Senha atualizada') ||
        message.includes('Hotmart') ||
        message.includes('Novo usuário registrado');

    if (!isError && !isWhitelistedInfo) {
        return;
    }

    await writeSystemLog(level, message, context, stack_trace);
}

/**
 * Logger de observabilidade (requisições e integrações). Só vai para o banco o que
 * shouldPersistSystemLog / shouldPersistRequestObservation aceitam: erro, lentidão ou operação do robô.
 */
export async function logStructuredEvent(
    level: LogLevel,
    message: string,
    context: Record<string, any> = {},
    stack_trace?: string
) {
    await writeSystemLog(level, message, {
        observability: true,
        ...context,
    }, stack_trace);
}
