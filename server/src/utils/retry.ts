import axios from "axios";

const TRANSIENT_STATUS_CODES = new Set([429, 500, 502, 503, 504]);
const TRANSIENT_ERROR_CODES = new Set([
    "ECONNABORTED", "ECONNRESET", "ECONNREFUSED", "EAI_AGAIN",
    "ENETUNREACH", "ETIMEDOUT", "UND_ERR_CONNECT_TIMEOUT",
]);

function statusFromError(error: unknown) {
    if (axios.isAxiosError(error)) return error.response?.status;
    if (error && typeof error === "object" && "status" in error) {
        const status = Number((error as { status?: unknown }).status);
        return Number.isFinite(status) ? status : undefined;
    }
    return undefined;
}

export function isTransientError(error: unknown) {
    const status = statusFromError(error);
    if (status && TRANSIENT_STATUS_CODES.has(status)) return true;
    const code = error && typeof error === "object" && "code" in error
        ? String((error as { code?: unknown }).code || "").toUpperCase()
        : "";
    if (TRANSIENT_ERROR_CODES.has(code)) return true;
    const message = error instanceof Error ? error.message.toLowerCase() : String(error || "").toLowerCase();
    return [
        "service is currently unavailable", "service unavailable", "temporarily unavailable",
        "fetch failed", "network error", "socket hang up", "timeout", "timed out", "too many requests",
    ].some((fragment) => message.includes(fragment));
}

export async function withRetry<T>(
    operation: () => PromiseLike<T>,
    options: { attempts?: number; delaysMs?: number[]; label?: string } = {}
): Promise<T> {
    const attempts = Math.max(1, options.attempts ?? 3);
    const delays = options.delaysMs ?? [1000, 3000, 8000];
    for (let attempt = 1; attempt <= attempts; attempt += 1) {
        try {
            return await operation();
        } catch (error) {
            if (attempt >= attempts || !isTransientError(error)) throw error;
            const delay = delays[Math.min(attempt - 1, delays.length - 1)] ?? 1000;
            console.warn(`[Retry] ${options.label || "operation"} failed (${attempt}/${attempts}); retrying in ${delay}ms`);
            await new Promise((resolve) => setTimeout(resolve, delay));
        }
    }
    throw new Error(`${options.label || "Operation"} failed`);
}
