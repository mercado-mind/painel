/**
 * Auto-configuração do webhook do ClickUp para comentários.
 *
 * No boot dos workers que já têm CHAVE_CLICKUP, confere o webhook que o painel
 * já usa (nunca cria outro) e, se faltarem taskCommentPosted/taskCommentUpdated,
 * acrescenta-os mantendo TODOS os eventos atuais.
 *
 * Quando aplica (CLICKUP_ENABLE_COMMENT_EVENTS):
 * - "true"  → aplica.
 * - "false" → não faz nada.
 * - ausente → aplica somente se o processo usa o banco de PRODUÇÃO
 *   (SUPABASE_URL do projeto dhgvskszxuhtbjldbkel). Em homologação/dev fica em
 *   modo só-leitura: apenas registra "faltam os eventos X", sem alterar o
 *   webhook (que pode ser o mesmo da produção).
 *
 * Idempotente, com lock no Redis, até 3 tentativas com recuo, passando pelo
 * limitador de API dos comentários. Nunca derruba o boot e nunca loga a chave
 * ou o payload; só o id do webhook e os eventos antes/depois.
 */

export const COMMENT_WEBHOOK_EVENTS = ["taskCommentPosted", "taskCommentUpdated"] as const;
export const PRODUCTION_SUPABASE_REF = "dhgvskszxuhtbjldbkel";
const WEBHOOK_PATH = "/api/clickup/webhook";

export interface WebhookInfo {
    id: string;
    endpoint: string;
    events: string[];
    status?: string | null;
}

export interface WebhookSetupApi {
    listWebhooks(): Promise<WebhookInfo[]>;
    updateWebhook(webhook: WebhookInfo, events: string[]): Promise<void>;
}

export interface WebhookSetupDeps {
    api: WebhookSetupApi;
    lock: { tryAcquire(key: string, ttlSeconds: number): Promise<boolean>; release(key: string): Promise<void> };
    limiter: { acquire(): Promise<void> };
    env: Record<string, string | undefined>;
    log: (message: string) => void;
    sleep?: (ms: number) => Promise<void>;
    namespace?: string;
}

export type SetupMode = "apply" | "dry-run" | "disabled";

export type SetupResult =
    | { outcome: "disabled" }
    | { outcome: "locked" }
    | { outcome: "no-key" }
    | { outcome: "not-found"; candidates: number }
    | { outcome: "already-subscribed"; webhookId: string; events: string[] }
    | { outcome: "missing"; webhookId: string; missing: string[]; events: string[] }
    | { outcome: "updated"; webhookId: string; before: string[]; after: string[] }
    | { outcome: "failed"; error: string };

export function resolveSetupMode(env: Record<string, string | undefined>): SetupMode {
    const flag = String(env.CLICKUP_ENABLE_COMMENT_EVENTS ?? "").trim().toLowerCase();
    if (flag === "false" || flag === "0" || flag === "off") return "disabled";
    if (flag === "true" || flag === "1" || flag === "on") return "apply";
    return String(env.SUPABASE_URL || "").includes(PRODUCTION_SUPABASE_REF) ? "apply" : "dry-run";
}

/** Eventos finais: os atuais na mesma ordem, mais os de comentário que faltarem. */
export function mergeCommentEvents(current: string[]): { events: string[]; missing: string[] } {
    if (current.includes("*")) return { events: [...current], missing: [] };
    const missing = COMMENT_WEBHOOK_EVENTS.filter((event) => !current.includes(event));
    return { events: [...current, ...missing], missing };
}

export function pickPanelWebhook(webhooks: WebhookInfo[], env: Record<string, string | undefined>): WebhookInfo[] {
    const wanted = String(env.CLICKUP_WEBHOOK_ID || "").trim();
    if (wanted) return webhooks.filter((webhook) => String(webhook.id) === wanted);
    return webhooks.filter((webhook) => String(webhook.endpoint || "").includes(WEBHOOK_PATH));
}

async function withRetries<T>(fn: () => Promise<T>, sleep: (ms: number) => Promise<void>, attempts = 3): Promise<T> {
    let lastError: unknown;
    for (let attempt = 1; attempt <= attempts; attempt += 1) {
        try {
            return await fn();
        } catch (error) {
            lastError = error;
            if (attempt < attempts) await sleep(2_000 * 2 ** (attempt - 1));
        }
    }
    throw lastError;
}

export async function ensureCommentWebhookEvents(deps: WebhookSetupDeps, options: { forceDryRun?: boolean } = {}): Promise<SetupResult> {
    const log = deps.log;
    const sleep = deps.sleep || ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
    try {
        const mode = options.forceDryRun ? "dry-run" : resolveSetupMode(deps.env);
        if (mode === "disabled") {
            log("[ClickUpWebhookSetup] Desligado (CLICKUP_ENABLE_COMMENT_EVENTS=false).");
            return { outcome: "disabled" };
        }
        if (!String(deps.env.CHAVE_CLICKUP || "").trim()) {
            log("[ClickUpWebhookSetup] CHAVE_CLICKUP ausente; nada a conferir.");
            return { outcome: "no-key" };
        }
        const lockKey = `${deps.namespace || "painel"}:clickup-webhook-comment-setup`;
        if (!await deps.lock.tryAcquire(lockKey, 120)) {
            log("[ClickUpWebhookSetup] Outra instância já está conferindo o webhook.");
            return { outcome: "locked" };
        }
        try {
            const webhooks = await withRetries(async () => {
                await deps.limiter.acquire();
                return deps.api.listWebhooks();
            }, sleep);
            const candidates = pickPanelWebhook(webhooks, deps.env);
            if (candidates.length !== 1) {
                log(`[ClickUpWebhookSetup] Esperava 1 webhook do painel, encontrei ${candidates.length}. Nada alterado (use CLICKUP_WEBHOOK_ID).`);
                return { outcome: "not-found", candidates: candidates.length };
            }
            const webhook = candidates[0];
            const before = Array.isArray(webhook.events) ? [...webhook.events] : [];
            const { events, missing } = mergeCommentEvents(before);
            if (!missing.length) {
                log(`[ClickUpWebhookSetup] Webhook ${webhook.id} já recebe os eventos de comentário.`);
                return { outcome: "already-subscribed", webhookId: webhook.id, events: before };
            }
            if (mode === "dry-run") {
                log(`[ClickUpWebhookSetup] Modo só-leitura: no webhook ${webhook.id} faltam os eventos ${missing.join(", ")} (nada alterado).`);
                return { outcome: "missing", webhookId: webhook.id, missing, events: before };
            }
            await withRetries(async () => {
                await deps.limiter.acquire();
                await deps.api.updateWebhook(webhook, events);
            }, sleep);
            log(`[ClickUpWebhookSetup] Webhook ${webhook.id} atualizado. Antes: ${before.join(", ")}. Depois: ${events.join(", ")}.`);
            return { outcome: "updated", webhookId: webhook.id, before, after: events };
        } finally {
            await deps.lock.release(lockKey).catch(() => undefined);
        }
    } catch (error: any) {
        const status = error?.response?.status ? `HTTP ${error.response.status}` : String(error?.name || "erro");
        log(`[ClickUpWebhookSetup] Falhou (${status}); o boot segue normalmente.`);
        return { outcome: "failed", error: status };
    }
}
