/**
 * Comentários das tarefas do ClickUp no painel (somente leitura do ClickUp).
 *
 * Regra de leitura (decisão do Pedro, 22/10):
 * - Tarefa nunca conferida (sem linha em clickup_task_comment_sync com
 *   last_fetched_at) → busca na API do ClickUp (paginado), grava tudo e registra
 *   o controle. Das próximas vezes lê só do banco, mesmo com 0 comentários.
 * - Webhook taskCommentPosted / taskCommentUpdated mantém o banco atualizado.
 * - "Atualizar comentários" força 1 busca (no máximo 1 por tarefa a cada 60 s)
 *   e marca deleted_at nos que sumiram (o ClickUp não avisa exclusões).
 * - Toda chamada à API passa pelo ClickUpCommentRateLimiter.
 * - O texto dos comentários nunca é registrado em log.
 */
import { ClickUpCommentsBusyError } from "./clickupCommentRateLimiter";

export const COMMENT_REFRESH_COOLDOWN_SECONDS = 60;
export const COMMENTS_BUSY_MESSAGE = "Comentários carregando, tente em instantes.";

export interface CommentRow {
    comment_id: string;
    task_id: string;
    author_id: string | null;
    author_name: string | null;
    comment_text: string;
    comment_data: any;
    date_created: number | null;
    date_updated: number | null;
    resolved: boolean | null;
    deleted_at: string | null;
    synced_at: string;
}

export interface CommentSyncRow {
    task_id: string;
    last_fetched_at: string | null;
    comment_count: number;
    last_comment_at: number | null;
}

export interface CommentStore {
    getSync(taskId: string): Promise<CommentSyncRow | null>;
    listComments(taskId: string): Promise<CommentRow[]>;
    upsertComments(rows: CommentRow[]): Promise<void>;
    /** Marca deleted_at nos comentários da tarefa que não estão em keepIds. Retorna quantos. */
    markMissingDeleted(taskId: string, keepIds: string[], at: string): Promise<number>;
    upsertSync(row: CommentSyncRow): Promise<void>;
}

export interface CommentApi {
    /** Todos os comentários da tarefa (já paginados), passando pelo limitador. */
    fetchTaskComments(taskId: string): Promise<any[]>;
}

export interface CommentLocks {
    /** SET NX com expiração; true se adquiriu. */
    tryAcquire(key: string, ttlSeconds: number): Promise<boolean>;
    release(key: string): Promise<void>;
}

export interface PublicComment {
    id: string;
    authorName: string;
    date: number | null;
    text: string;
    resolved: boolean;
}

export interface CommentsResult {
    taskId: string;
    status: "ok" | "loading" | "throttled";
    message: string | null;
    checkedAt: string | null;
    source: "database" | "clickup";
    comments: PublicComment[];
}

function toNumber(value: unknown): number | null {
    const number = Number(value);
    return Number.isFinite(number) && number > 0 ? number : null;
}

function plainText(raw: any): string {
    if (typeof raw?.comment_text === "string") return raw.comment_text;
    if (typeof raw?.text_content === "string") return raw.text_content;
    if (Array.isArray(raw?.comment)) return raw.comment.map((part: any) => String(part?.text ?? "")).join("");
    return "";
}

/** Normaliza um comentário vindo da API (GET comments) ou do webhook. */
export function normalizeComment(raw: any, taskId: string, syncedAt: string, fallbackUser?: any): CommentRow | null {
    const id = raw?.id ?? raw?.comment_id;
    if (id === undefined || id === null || id === "") return null;
    const user = raw?.user || raw?.comment_by || fallbackUser || {};
    return {
        comment_id: String(id),
        task_id: String(taskId),
        author_id: user?.id !== undefined && user?.id !== null ? String(user.id) : null,
        author_name: user?.username || user?.email || null,
        comment_text: plainText(raw),
        comment_data: raw,
        date_created: toNumber(raw?.date),
        date_updated: toNumber(raw?.date_updated),
        resolved: typeof raw?.resolved === "boolean" ? raw.resolved : null,
        deleted_at: null,
        synced_at: syncedAt,
    };
}

export interface WebhookCommentInfo {
    /** true quando o payload trouxe o comentário completo (id + texto). */
    complete: boolean;
    comments: any[];
    users: any[];
}

/** Extrai comentários dos history_items do webhook do ClickUp. */
export function commentsFromHistoryItems(historyItems: any[] | null | undefined): WebhookCommentInfo {
    const items = (historyItems || []).filter((item) => item?.field === "comment" || item?.comment);
    const withComment = items.filter((item) => item?.comment && (item.comment.id ?? null) !== null);
    const complete = withComment.length > 0 && withComment.every((item) =>
        typeof item.comment.text_content === "string" || typeof item.comment.comment_text === "string" || Array.isArray(item.comment.comment));
    return {
        complete,
        comments: withComment.map((item) => item.comment),
        users: withComment.map((item) => item.user || null),
    };
}

/** Descreve o formato do payload sem expor conteúdo (para observabilidade). */
export function describeCommentPayload(historyItems: any[] | null | undefined): "complete" | "partial" | "none" {
    const info = commentsFromHistoryItems(historyItems);
    if (info.complete) return "complete";
    return (historyItems || []).some((item) => item?.field === "comment" || item?.comment) ? "partial" : "none";
}

function toPublic(row: CommentRow): PublicComment {
    return {
        id: row.comment_id,
        authorName: row.author_name || "Sem nome",
        date: row.date_created,
        text: row.comment_text || "",
        resolved: row.resolved === true,
    };
}

function visibleSorted(rows: CommentRow[]): PublicComment[] {
    return rows
        .filter((row) => !row.deleted_at)
        .sort((a, b) => Number(b.date_created || 0) - Number(a.date_created || 0))
        .map(toPublic);
}

export class ClickUpCommentCore {
    constructor(
        private readonly store: CommentStore,
        private readonly api: CommentApi,
        private readonly locks: CommentLocks,
        private readonly namespace: string,
        private readonly now: () => number = Date.now,
    ) {}

    private async syncSummary(taskId: string, fetchedAt: string | null, previous: CommentSyncRow | null) {
        const rows = (await this.store.listComments(taskId)).filter((row) => !row.deleted_at);
        await this.store.upsertSync({
            task_id: taskId,
            last_fetched_at: fetchedAt ?? previous?.last_fetched_at ?? null,
            comment_count: rows.length,
            last_comment_at: rows.reduce<number | null>((max, row) =>
                row.date_created && (!max || row.date_created > max) ? row.date_created : max, null),
        });
    }

    /** Busca completa na API: grava (upsert idempotente), marca excluídos e registra o controle. */
    private async fetchAndStore(taskId: string, previous: CommentSyncRow | null): Promise<number> {
        const raw = await this.api.fetchTaskComments(taskId);
        const syncedAt = new Date(this.now()).toISOString();
        const rows = raw.map((item) => normalizeComment(item, taskId, syncedAt)).filter((row): row is CommentRow => Boolean(row));
        if (rows.length) await this.store.upsertComments(rows);
        const removed = await this.store.markMissingDeleted(taskId, rows.map((row) => row.comment_id), syncedAt);
        await this.syncSummary(taskId, syncedAt, previous);
        return removed;
    }

    async getComments(taskId: string, options: { force?: boolean } = {}): Promise<CommentsResult> {
        const previous = await this.store.getSync(taskId);
        const checked = Boolean(previous?.last_fetched_at);
        const fromDb = async (status: CommentsResult["status"], message: string | null): Promise<CommentsResult> => {
            const sync = status === "ok" ? previous : await this.store.getSync(taskId);
            return {
                taskId,
                status,
                message,
                checkedAt: sync?.last_fetched_at ?? null,
                source: "database",
                comments: visibleSorted(await this.store.listComments(taskId)),
            };
        };

        if (checked && !options.force) return fromDb("ok", null);

        if (options.force) {
            const allowed = await this.locks.tryAcquire(`${this.namespace}:clickup-comments:refresh:${taskId}`, COMMENT_REFRESH_COOLDOWN_SECONDS);
            if (!allowed) return fromDb("throttled", "Comentários já atualizados há pouco. Tente de novo em até 1 minuto.");
        }
        const fetchLock = `${this.namespace}:clickup-comments:fetch:${taskId}`;
        if (!await this.locks.tryAcquire(fetchLock, 30)) return fromDb("loading", COMMENTS_BUSY_MESSAGE);
        try {
            await this.fetchAndStore(taskId, previous);
        } catch (error) {
            if (error instanceof ClickUpCommentsBusyError) return fromDb("loading", COMMENTS_BUSY_MESSAGE);
            throw error;
        } finally {
            await this.locks.release(fetchLock);
        }
        const sync = await this.store.getSync(taskId);
        return {
            taskId,
            status: "ok",
            message: null,
            checkedAt: sync?.last_fetched_at ?? null,
            source: "clickup",
            comments: visibleSorted(await this.store.listComments(taskId)),
        };
    }

    /**
     * Webhook taskCommentPosted / taskCommentUpdated.
     * Payload completo → grava direto, sem API. Incompleto → busca na API
     * (lança ClickUpCommentsBusyError para o BullMQ tentar de novo depois).
     */
    async handleWebhook(taskId: string, historyItems: any[] | null | undefined): Promise<"payload" | "api"> {
        const info = commentsFromHistoryItems(historyItems);
        const previous = await this.store.getSync(taskId);
        if (info.complete) {
            const syncedAt = new Date(this.now()).toISOString();
            const rows = info.comments
                .map((comment, index) => normalizeComment(comment, taskId, syncedAt, info.users[index]))
                .filter((row): row is CommentRow => Boolean(row));
            await this.store.upsertComments(rows);
            // Não marca a tarefa como "conferida": comentários antigos ainda
            // podem não estar no banco; a primeira abertura busca o histórico.
            await this.syncSummary(taskId, null, previous);
            return "payload";
        }
        await this.fetchAndStore(taskId, previous);
        return "api";
    }
}
