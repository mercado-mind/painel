import { supabase } from "../config/supabase";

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

async function writeSystemLog(
    level: LogLevel,
    message: string,
    context: Record<string, any> = {},
    stack_trace?: string
) {
    try {
        const { error } = await supabase
            .from('system_logs')
            .insert([{
                level: mapLevel(level),
                message,
                context: sanitizeLogContext(context),
                stack_trace: stack_trace || null
            }]);

        if (error) {
            console.error("Critical error writing to system_logs:", error.message || error);
        }
    } catch (e: any) {
        console.error("Logger exception:", e?.message || e);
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
 * Logger de observabilidade. Diferente do logSystemEvent, eventos estruturados
 * de request/integração são sempre persistidos para alimentar o Admin.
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
