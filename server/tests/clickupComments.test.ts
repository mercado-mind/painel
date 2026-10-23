import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import {
    ClickUpCommentCore,
    commentsFromHistoryItems,
    describeCommentPayload,
    normalizeComment,
    type CommentApi,
    type CommentLocks,
    type CommentRow,
    type CommentStore,
    type CommentSyncRow,
} from "../src/services/clickupCommentService";
import {
    ClickUpCommentRateLimiter,
    ClickUpCommentsBusyError,
    COMMENT_CALLS_PER_MINUTE,
    parseRateLimitHeaders,
    type RateLimitStore,
} from "../src/services/clickupCommentRateLimiter";

const NOW = Date.UTC(2026, 9, 22, 22, 0);

function memoryStore() {
    const comments = new Map<string, CommentRow>();
    const sync = new Map<string, CommentSyncRow>();
    const calls = { upserts: 0 };
    const store: CommentStore = {
        async getSync(taskId) { return sync.get(taskId) || null; },
        async listComments(taskId) { return [...comments.values()].filter((row) => row.task_id === taskId); },
        async upsertComments(rows) { calls.upserts += 1; for (const row of rows) comments.set(row.comment_id, { ...row }); },
        async markMissingDeleted(taskId, keepIds, at) {
            let count = 0;
            for (const row of comments.values()) {
                if (row.task_id === taskId && !row.deleted_at && !keepIds.includes(row.comment_id)) { row.deleted_at = at; count += 1; }
            }
            return count;
        },
        async upsertSync(row) { sync.set(row.task_id, { ...row }); },
    };
    return { store, comments, sync, calls };
}

function fakeApi(responses: any[][] | (() => any[])) {
    let calls = 0;
    const api: CommentApi = {
        async fetchTaskComments() {
            calls += 1;
            if (typeof responses === "function") return responses();
            return responses[Math.min(calls - 1, responses.length - 1)];
        },
    };
    return { api, calls: () => calls };
}

function memoryLocks(): CommentLocks & { keys: Map<string, number> } {
    const keys = new Map<string, number>();
    return {
        keys,
        async tryAcquire(key, ttl) {
            const until = keys.get(key);
            if (until && until > NOW) return false;
            keys.set(key, NOW + ttl * 1000);
            return true;
        },
        async release(key) { keys.delete(key); },
    };
}

const rawComment = (id: string, date: number, text = "texto") => ({ id, date: String(date), comment_text: text, user: { id: 7, username: "Ana" }, resolved: false });

test("tarefa nunca conferida busca na API, grava e registra o controle", async () => {
    const db = memoryStore();
    const { api, calls } = fakeApi([[rawComment("c1", NOW - 1000), rawComment("c2", NOW)]]);
    const core = new ClickUpCommentCore(db.store, api, memoryLocks(), "test", () => NOW);
    const result = await core.getComments("t1");
    assert.equal(calls(), 1);
    assert.equal(result.source, "clickup");
    assert.deepEqual(result.comments.map((comment) => comment.id), ["c2", "c1"]); // mais recente primeiro
    const sync = db.sync.get("t1")!;
    assert.ok(sync.last_fetched_at);
    assert.equal(sync.comment_count, 2);
    assert.equal(sync.last_comment_at, NOW);
});

test("tarefa conferida com 0 comentários lê do banco e não chama a API", async () => {
    const db = memoryStore();
    const { api, calls } = fakeApi([[]]);
    const core = new ClickUpCommentCore(db.store, api, memoryLocks(), "test", () => NOW);
    await core.getComments("t0");
    assert.equal(calls(), 1);
    assert.equal(db.sync.get("t0")!.comment_count, 0);
    const again = await core.getComments("t0");
    const third = await core.getComments("t0");
    assert.equal(calls(), 1);
    assert.equal(again.source, "database");
    assert.equal(third.comments.length, 0);
    assert.equal(again.status, "ok");
});

test("gravação é idempotente: upsert por comment_id não duplica", async () => {
    const db = memoryStore();
    const { api } = fakeApi([[rawComment("c1", NOW)], [rawComment("c1", NOW, "editado")]]);
    const locks = memoryLocks();
    const core = new ClickUpCommentCore(db.store, api, locks, "test", () => NOW);
    await core.getComments("t1");
    locks.keys.clear();
    await core.getComments("t1", { force: true });
    assert.equal(db.comments.size, 1);
    assert.equal(db.comments.get("c1")!.comment_text, "editado");
});

test("atualizar comentários marca excluídos e respeita 1 busca por tarefa a cada 60 s", async () => {
    const db = memoryStore();
    const { api, calls } = fakeApi([[rawComment("c1", NOW - 5), rawComment("c2", NOW)], [rawComment("c2", NOW)]]);
    const core = new ClickUpCommentCore(db.store, api, memoryLocks(), "test", () => NOW);
    await core.getComments("t1");
    const refreshed = await core.getComments("t1", { force: true });
    assert.equal(calls(), 2);
    assert.ok(db.comments.get("c1")!.deleted_at);
    assert.deepEqual(refreshed.comments.map((comment) => comment.id), ["c2"]);
    assert.equal(db.sync.get("t1")!.comment_count, 1);
    const throttled = await core.getComments("t1", { force: true });
    assert.equal(calls(), 2);
    assert.equal(throttled.status, "throttled");
    assert.deepEqual(throttled.comments.map((comment) => comment.id), ["c2"]);
});

test("limite do ClickUp: drawer recebe 'carregando' e a tarefa continua não conferida", async () => {
    const db = memoryStore();
    const api: CommentApi = { async fetchTaskComments() { throw new ClickUpCommentsBusyError(30_000); } };
    const core = new ClickUpCommentCore(db.store, api, memoryLocks(), "test", () => NOW);
    const result = await core.getComments("t1");
    assert.equal(result.status, "loading");
    assert.match(String(result.message), /carregando, tente em instantes/);
    assert.equal(db.sync.get("t1"), undefined);
});

test("webhook com comentário completo grava direto, sem API e sem marcar como conferida", async () => {
    const db = memoryStore();
    const { api, calls } = fakeApi([[]]);
    const core = new ClickUpCommentCore(db.store, api, memoryLocks(), "test", () => NOW);
    const items = [{ field: "comment", user: { id: 9, username: "Bia" }, comment: { id: "c9", date: String(NOW), text_content: "Olá @Ana", comment: [{ text: "Olá @Ana" }] } }];
    assert.equal(describeCommentPayload(items), "complete");
    assert.equal(await core.handleWebhook("t1", items), "payload");
    assert.equal(calls(), 0);
    assert.equal(db.comments.get("c9")!.author_name, "Bia");
    assert.equal(db.comments.get("c9")!.comment_text, "Olá @Ana");
    assert.equal(db.sync.get("t1")!.last_fetched_at, null);
    assert.equal(db.sync.get("t1")!.comment_count, 1);
    // Primeira abertura depois disso ainda busca o histórico completo.
    await core.getComments("t1");
    assert.equal(calls(), 1);
});

test("webhook sem conteúdo do comentário busca na API", async () => {
    const db = memoryStore();
    const { api, calls } = fakeApi([[rawComment("c5", NOW)]]);
    const core = new ClickUpCommentCore(db.store, api, memoryLocks(), "test", () => NOW);
    const items = [{ field: "comment", after: "c5" }];
    assert.equal(describeCommentPayload(items), "partial");
    assert.equal(commentsFromHistoryItems(items).complete, false);
    assert.equal(await core.handleWebhook("t1", items), "api");
    assert.equal(calls(), 1);
    assert.ok(db.comments.has("c5"));
    assert.equal(describeCommentPayload([{ field: "status" }]), "none");
});

test("normalização guarda texto simples e ignora comentário sem id", () => {
    const row = normalizeComment({ id: 1, date: "1761170000000", comment: [{ text: "a " }, { text: "<b>b</b>" }], user: { email: "x@y" } }, "t", "now")!;
    assert.equal(row.comment_text, "a <b>b</b>"); // a tela renderiza como texto (sem HTML)
    assert.equal(row.author_name, "x@y");
    assert.equal(normalizeComment({ comment_text: "sem id" }, "t", "now"), null);
});

function memoryRateStore(): RateLimitStore & { values: Map<string, string> } {
    const values = new Map<string, string>();
    return {
        values,
        async incr(key) { const next = Number(values.get(key) || 0) + 1; values.set(key, String(next)); return next; },
        async get(key) { return values.get(key) ?? null; },
        async set(key, value) { values.set(key, value); },
    };
}

test("limitador: no máximo 20 chamadas de comentário por minuto", async () => {
    let now = NOW;
    const limiter = new ClickUpCommentRateLimiter(memoryRateStore(), "test", () => now);
    for (let index = 0; index < COMMENT_CALLS_PER_MINUTE; index += 1) await limiter.acquire();
    await assert.rejects(limiter.acquire(), ClickUpCommentsBusyError);
    now += 60_000;
    await limiter.acquire();
});

test("limitador: 429 e saldo baixo do ClickUp fazem os comentários recuarem", async () => {
    let now = NOW;
    const limiter = new ClickUpCommentRateLimiter(memoryRateStore(), "test", () => now);
    const error = await limiter.rateLimited(parseRateLimitHeaders({ "x-ratelimit-reset": String(Math.floor((NOW + 30_000) / 1000)) }));
    assert.ok(error instanceof ClickUpCommentsBusyError);
    await assert.rejects(limiter.acquire(), ClickUpCommentsBusyError);
    now += 31_000;
    await limiter.acquire();
    // Saldo do token abaixo da reserva: recua para deixar o orçamento às tarefas.
    await limiter.observe({ remaining: 10, resetAtMs: now + 20_000 });
    await assert.rejects(limiter.acquire(), ClickUpCommentsBusyError);
    now += 21_000;
    await limiter.observe({ remaining: 95, resetAtMs: now + 60_000 });
    await limiter.acquire();
});

test("sincronização de tarefas existente não toca nas tabelas de comentários", () => {
    for (const file of ["clickupTaskStore.ts", "clickupReconciliationService.ts", "clickupService.ts", "clickupFolderStore.ts"]) {
        const source = readFileSync(new URL(`../src/services/${file}`, import.meta.url), "utf8");
        assert.equal(source.includes("clickup_task_comment"), false, file);
    }
    const webhook = readFileSync(new URL("../src/services/clickupWebhookJobService.ts", import.meta.url), "utf8");
    assert.ok(webhook.includes("COMMENT_EVENTS.has(job.event)"));
    const controller = readFileSync(new URL("../src/controllers/clickupController.ts", import.meta.url), "utf8");
    const handler = controller.slice(controller.indexOf("private async respondTaskComments"), controller.indexOf("async getOperationalClientAnalysis"));
    assert.ok(handler.includes('req.user?.role !== "funcionario"'));
    assert.equal(/console\.(log|error|warn)\([^)]*comment_text/.test(handler), false);
    const routes = readFileSync(new URL("../src/routes/clickupRoutes.ts", import.meta.url), "utf8");
    assert.ok(routes.includes('router.get("/task-comments/:taskId"'));
    assert.ok(routes.indexOf("router.use(authenticateUser)") < routes.indexOf('"/task-comments/:taskId"'));
});
