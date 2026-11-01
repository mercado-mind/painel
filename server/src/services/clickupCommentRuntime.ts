import axios from "axios";
import { portaoClickup } from "./clickupLimiter";
import { supabase } from "../config/supabase";
import { redis } from "../config/redis";
import { QUEUE_NAMESPACE } from "../queues/queueNames";
import { ClickUpCommentRateLimiter, parseRateLimitHeaders, RateLimitStore } from "./clickupCommentRateLimiter";
import { ClickUpCommentCore, CommentApi, CommentLocks, CommentRow, CommentStore, CommentSyncRow } from "./clickupCommentService";

const PAGE_LIMIT = 25; // GET /task/{id}/comment devolve até 25 por página.
const MAX_PAGES = 40;

const redisStore: RateLimitStore = {
    async incr(key, ttlSeconds) {
        const value = await redis.incr(key);
        if (value === 1) await redis.expire(key, ttlSeconds);
        return value;
    },
    get: (key) => redis.get(key),
    async set(key, value, ttlSeconds) {
        await redis.set(key, value, "EX", ttlSeconds);
    },
};

export const clickUpCommentRateLimiter = new ClickUpCommentRateLimiter(redisStore, QUEUE_NAMESPACE);

function apiKey() {
    const key = process.env.CHAVE_CLICKUP?.replace(/['"\r\n]+/g, "").trim();
    if (!key) throw new Error("CHAVE_CLICKUP not configured");
    return key;
}

const clickUpApi: CommentApi = {
    async fetchTaskComments(taskId) {
        const all: any[] = [];
        let start: string | null = null;
        let startId: string | null = null;
        for (let page = 0; page < MAX_PAGES; page += 1) {
            await clickUpCommentRateLimiter.acquire();
            await portaoClickup.vaga();
            let response;
            try {
                response = await axios.get(`https://api.clickup.com/api/v2/task/${encodeURIComponent(taskId)}/comment`, {
                    headers: { Authorization: apiKey() },
                    params: start && startId ? { start, start_id: startId } : undefined,
                    timeout: 15_000,
                });
            } catch (error: any) {
                if (error?.response?.status === 429) {
                    throw await clickUpCommentRateLimiter.rateLimited(parseRateLimitHeaders(error.response.headers));
                }
                if (error?.response?.status === 404) return [];
                throw new Error(`ClickUp comments HTTP ${error?.response?.status || "erro de rede"}`);
            }
            await clickUpCommentRateLimiter.observe(parseRateLimitHeaders(response.headers));
            const comments: any[] = Array.isArray(response.data?.comments) ? response.data.comments : [];
            const fresh = comments.filter((comment) => !all.some((existing) => String(existing.id) === String(comment.id)));
            all.push(...fresh);
            if (comments.length < PAGE_LIMIT || !fresh.length) break;
            // Paginação do ClickUp: data e id do comentário mais antigo da página.
            const oldest = comments[comments.length - 1];
            start = String(oldest.date);
            startId = String(oldest.id);
        }
        return all;
    },
};

const supabaseStore: CommentStore = {
    async getSync(taskId) {
        const { data, error } = await supabase
            .from("clickup_task_comment_sync")
            .select("task_id, last_fetched_at, comment_count, last_comment_at")
            .eq("task_id", taskId)
            .maybeSingle();
        if (error) throw error;
        return (data as CommentSyncRow | null) || null;
    },
    async listComments(taskId) {
        const { data, error } = await supabase
            .from("clickup_task_comments")
            .select("comment_id, task_id, author_id, author_name, comment_text, date_created, date_updated, resolved, deleted_at, synced_at")
            .eq("task_id", taskId)
            .order("date_created", { ascending: false })
            .limit(1000);
        if (error) throw error;
        return ((data || []) as any[]).map((row) => ({ ...row, comment_data: null })) as CommentRow[];
    },
    async upsertComments(rows) {
        for (let index = 0; index < rows.length; index += 200) {
            const { error } = await supabase
                .from("clickup_task_comments")
                .upsert(rows.slice(index, index + 200), { onConflict: "comment_id" });
            if (error) throw error;
        }
    },
    async markMissingDeleted(taskId, keepIds, at) {
        let query = supabase
            .from("clickup_task_comments")
            .update({ deleted_at: at, synced_at: at })
            .eq("task_id", taskId)
            .is("deleted_at", null);
        if (keepIds.length) query = query.not("comment_id", "in", `(${keepIds.map((id) => `"${id.replace(/"/g, "")}"`).join(",")})`);
        const { data, error } = await query.select("comment_id");
        if (error) throw error;
        return (data || []).length;
    },
    async upsertSync(row) {
        const { error } = await supabase
            .from("clickup_task_comment_sync")
            .upsert({ ...row, updated_at: new Date().toISOString() }, { onConflict: "task_id" });
        if (error) throw error;
    },
};

const redisLocks: CommentLocks = {
    async tryAcquire(key, ttlSeconds) {
        return (await redis.set(key, "1", "EX", ttlSeconds, "NX")) === "OK";
    },
    async release(key) {
        await redis.del(key);
    },
};

export const ClickUpComments = new ClickUpCommentCore(supabaseStore, clickUpApi, redisLocks, QUEUE_NAMESPACE);

/** Confere se a tarefa existe no espelho local (evita chamadas à API para IDs arbitrários). */
export async function taskExistsInMirror(taskId: string): Promise<boolean> {
    const { data, error } = await supabase
        .from("clickup_tasks")
        .select("task_id")
        .eq("task_id", taskId)
        .is("deleted_at", null)
        .maybeSingle();
    if (error) throw error;
    return Boolean(data);
}
