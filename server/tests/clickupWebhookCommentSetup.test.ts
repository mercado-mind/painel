import assert from "node:assert/strict";
import test from "node:test";
import { detectSupabaseProject, supabaseProjectLabel } from "../src/config/supabaseProject";
import { buildClickUpUpdatePayload } from "../src/services/clickupRealtimePayload";
import { readFileSync } from "node:fs";
import {
    ensureCommentWebhookEvents,
    chooseWebhook,
    mergeCommentEvents,
    resolveSetupMode,
    type WebhookInfo,
    type WebhookSetupDeps,
} from "../src/services/clickupWebhookCommentSetup";

const PROD_ENV = { CHAVE_CLICKUP: "k", SUPABASE_URL: "https://dhgvskszxuhtbjldbkel.supabase.co" };
const DEV_ENV = { CHAVE_CLICKUP: "k", SUPABASE_URL: "https://xixiqxoxrhgmwarczrfb.supabase.co" };

function setup(webhooks: WebhookInfo[], env: Record<string, string | undefined>, overrides: Partial<WebhookSetupDeps> = {}) {
    const updates: Array<{ id: string; events: string[] }> = [];
    const logs: string[] = [];
    const held = new Set<string>();
    let limiterCalls = 0;
    const deps: WebhookSetupDeps = {
        api: {
            async listWebhooks() { return webhooks.map((webhook) => ({ ...webhook, events: [...webhook.events] })); },
            async updateWebhook(webhook, events) { updates.push({ id: webhook.id, events }); },
        },
        lock: {
            async tryAcquire(key) { if (held.has(key)) return false; held.add(key); return true; },
            async release(key) { held.delete(key); },
        },
        limiter: { async acquire() { limiterCalls += 1; } },
        env,
        log: (message) => logs.push(message),
        sleep: async () => undefined,
        namespace: "test",
        ...overrides,
    };
    return { deps, updates, logs, held, limiterCalls: () => limiterCalls };
}

const PROD_HOOK = "4045b0d7-f5e9-49d8-aff5-b98447c827f7";
const CURRENT = ["taskCreated", "taskUpdated", "taskDeleted", "taskStatusUpdated", "taskAssigneeUpdated", "taskDueDateUpdated", "taskTagUpdated", "taskMoved"];
const WITH_COMMENTS = [...CURRENT, "taskCommentPosted", "taskCommentUpdated"];

// Espelha a listagem real do workspace (ids encurtados onde não importam).
const prodActive = (events = CURRENT): WebhookInfo => ({ id: PROD_HOOK, endpoint: "https://painel.mercadomind.com.br/api/webhooks/clickup-callback", events: [...events], status: "active" });
const oldSuspended: WebhookInfo = { id: "c23deb86-aefd-4e35-8009-b5d062296ec1", endpoint: "https://painel.mercadomind.com.br/api/clickup/webhook", events: [...CURRENT], status: "suspended" };
const homologSuspended: WebhookInfo = { id: "33a22217", endpoint: "https://painel-git-homologacao.vercel.app/api/webhooks/clickup-callback", events: [...CURRENT], status: "suspended" };
const otherSystemActive: WebhookInfo = { id: "8e6d237e", endpoint: "https://cesatohbarlbsfohtedh.supabase.co/functions/v1/clickup", events: ["taskCreated"], status: "active" };
const n8nSuspended: WebhookInfo = { id: "b7603b40", endpoint: "https://n8n.example/webhook/x", events: ["*"], status: "suspended" };
const ALL = () => [oldSuspended, prodActive(), homologSuspended, otherSystemActive, n8nSuspended];
const PROD_COUNTS = async () => ({ [PROD_HOOK]: 3473 });

test("cenário real: escolhe o webhook ativo com histórico, não o suspenso em /api/clickup/webhook", async () => {
    const ctx = setup(ALL(), PROD_ENV, { recentEventCounts: PROD_COUNTS });
    const result = await ensureCommentWebhookEvents(ctx.deps);
    assert.equal(result.outcome, "updated");
    assert.deepEqual(ctx.updates, [{ id: PROD_HOOK, events: WITH_COMMENTS }]);
    assert.ok(ctx.logs.some((line) => line.includes("c23deb86-aefd-4e35-8009-b5d062296ec1 [suspended, /api/clickup/webhook")));
    assert.ok(ctx.logs.some((line) => line.includes(`Escolhido ${PROD_HOOK}`)));
    assert.ok(ctx.logs.every((line) => !line.includes("cesatohbarlbsfohtedh") && !line.includes("n8n.example")));
});

test("suspenso nunca é escolhido, nem com histórico nem por CLICKUP_WEBHOOK_ID", async () => {
    assert.equal(chooseWebhook([oldSuspended], { [oldSuspended.id]: 999 }, {}).webhook, null);
    const byId = setup(ALL(), { ...PROD_ENV, CLICKUP_WEBHOOK_ID: oldSuspended.id }, { recentEventCounts: PROD_COUNTS });
    assert.equal((await ensureCommentWebhookEvents(byId.deps)).outcome, "not-found");
    assert.equal(byId.updates.length, 0);
    assert.ok(byId.logs.some((line) => line.includes("não está ativo (suspended)")));
});

test("outros sistemas ficam intocados: só o webhook escolhido recebe PUT", async () => {
    const ctx = setup(ALL(), PROD_ENV, { recentEventCounts: async () => ({ [PROD_HOOK]: 3473, [otherSystemActive.id]: 0 }) });
    await ensureCommentWebhookEvents(ctx.deps);
    assert.deepEqual(ctx.updates.map((update) => update.id), [PROD_HOOK]);
    // Sem histórico nenhum, nada é alterado (nem o ativo de outro sistema).
    const none = setup(ALL(), PROD_ENV, { recentEventCounts: async () => ({}) });
    assert.equal((await ensureCommentWebhookEvents(none.deps)).outcome, "not-found");
    assert.equal(none.updates.length, 0);
    assert.ok(none.logs.some((line) => line.includes("nenhum webhook ativo entregou eventos")));
    // Empate entre ativos: não altera.
    assert.equal(chooseWebhook(ALL(), { [PROD_HOOK]: 5, [otherSystemActive.id]: 5 }, {}).webhook, null);
});

test("CLICKUP_WEBHOOK_ID ativo tem prioridade sobre o histórico", async () => {
    const ctx = setup(ALL(), { ...PROD_ENV, CLICKUP_WEBHOOK_ID: PROD_HOOK }, { recentEventCounts: async () => ({}) });
    assert.equal((await ensureCommentWebhookEvents(ctx.deps)).outcome, "updated");
    assert.equal(ctx.updates[0].id, PROD_HOOK);
    const missing = setup(ALL(), { ...PROD_ENV, CLICKUP_WEBHOOK_ID: "nao-existe" }, { recentEventCounts: PROD_COUNTS });
    assert.equal((await ensureCommentWebhookEvents(missing.deps)).outcome, "not-found");
    assert.equal(missing.updates.length, 0);
});

test("falta 1 evento: acrescenta só o que falta, mantendo os atuais na ordem", async () => {
    const ctx = setup([prodActive([...CURRENT, "taskCommentPosted"])], PROD_ENV, { recentEventCounts: PROD_COUNTS });
    await ensureCommentWebhookEvents(ctx.deps);
    assert.deepEqual(ctx.updates[0].events, WITH_COMMENTS);
});

test("falta 0 evento (ou '*'): não altera nada", async () => {
    const ctx = setup([prodActive(WITH_COMMENTS)], PROD_ENV, { recentEventCounts: PROD_COUNTS });
    assert.equal((await ensureCommentWebhookEvents(ctx.deps)).outcome, "already-subscribed");
    assert.equal(ctx.updates.length, 0);
    assert.deepEqual(mergeCommentEvents(["*"]), { events: ["*"], missing: [] });
});

test("flag desligada não aplica; homologação/dev sem flag só registra o que falta", async () => {
    const off = setup(ALL(), { ...PROD_ENV, CLICKUP_ENABLE_COMMENT_EVENTS: "false" }, { recentEventCounts: PROD_COUNTS });
    assert.equal((await ensureCommentWebhookEvents(off.deps)).outcome, "disabled");
    assert.equal(off.updates.length, 0);
    const dev = setup(ALL(), DEV_ENV, { recentEventCounts: PROD_COUNTS });
    assert.equal((await ensureCommentWebhookEvents(dev.deps)).outcome, "missing");
    assert.equal(dev.updates.length, 0);
    assert.ok(dev.logs.some((line) => line.includes("faltam os eventos taskCommentPosted, taskCommentUpdated")));
    assert.equal(resolveSetupMode(PROD_ENV), "apply");
    const diag = setup(ALL(), PROD_ENV, { recentEventCounts: PROD_COUNTS });
    assert.equal((await ensureCommentWebhookEvents(diag.deps, { forceDryRun: true })).outcome, "missing");
    assert.equal(diag.updates.length, 0);
});

test("chave sem webhooks visíveis: não altera e explica", async () => {
    const empty = setup([], PROD_ENV);
    assert.equal((await ensureCommentWebhookEvents(empty.deps)).outcome, "not-found");
    assert.ok(empty.logs.some((line) => line.includes("não enxerga nenhum webhook")));
});

test("falha da API não quebra o boot: 3 tentativas e resultado 'failed'", async () => {
    let calls = 0;
    const ctx = setup([], PROD_ENV, {
        api: {
            async listWebhooks() { calls += 1; throw Object.assign(new Error("boom"), { response: { status: 500 } }); },
            async updateWebhook() { throw new Error("não deveria"); },
        },
    });
    assert.deepEqual(await ensureCommentWebhookEvents(ctx.deps), { outcome: "failed", error: "HTTP 500" });
    assert.equal(calls, 3);
    assert.equal(ctx.held.size, 0);
    const broken = setup(ALL(), PROD_ENV, { lock: { async tryAcquire() { throw new Error("redis"); }, async release() {} } });
    assert.equal((await ensureCommentWebhookEvents(broken.deps)).outcome, "failed");
});

test("lock impede execução dupla em paralelo", async () => {
    const ctx = setup(ALL(), PROD_ENV, { recentEventCounts: PROD_COUNTS });
    ctx.held.add("test:clickup-webhook-comment-setup");
    assert.equal((await ensureCommentWebhookEvents(ctx.deps)).outcome, "locked");
    ctx.held.clear();
    const [a, b] = await Promise.all([ensureCommentWebhookEvents(ctx.deps), ensureCommentWebhookEvents(ctx.deps)]);
    assert.deepEqual([a.outcome, b.outcome].sort(), ["locked", "updated"]);
    assert.equal(ctx.updates.length, 1);
});

test("o PUT nunca muda o status: só webhooks ativos chegam ao PUT, enviado como active", () => {
    const runtime = readFileSync(new URL("../src/services/clickupWebhookCommentSetupRuntime.ts", import.meta.url), "utf8");
    assert.ok(runtime.includes('status: "active"'));
    assert.equal(runtime.includes('"suspended" ?'), false);
});

test("o callback de produção (/api/webhooks/clickup-callback) usa o mesmo fluxo com caminho de comentário", () => {
    const routes = readFileSync(new URL("../src/routes/webhookRoutes.ts", import.meta.url), "utf8");
    const controller = readFileSync(new URL("../src/controllers/clickupWebhookController.ts", import.meta.url), "utf8");
    const service = readFileSync(new URL("../src/services/clickupWebhookJobService.ts", import.meta.url), "utf8");
    assert.ok(routes.includes('router.post("/clickup-callback", (req, res) => clickupWebhookController.handleWebhook(req, res))'));
    assert.ok(controller.includes("ClickUpWebhookJobService.enqueue(payload)"));
    assert.ok(service.includes('COMMENT_EVENTS = new Set(["taskCommentPosted", "taskCommentUpdated"])'));
    assert.ok(service.includes("commentHistoryItems: commentHistoryItems(payload)"));
});


const fakeJwt = (payload: object) => `x.${Buffer.from(JSON.stringify(payload)).toString("base64url")}.y`;

test("detecção de produção: ref na URL ou no JWT da chave do Supabase (mesma lógica do log [ENV] PROJETO)", () => {
    assert.equal(detectSupabaseProject({ SUPABASE_URL: "https://dhgvskszxuhtbjldbkel.supabase.co" }), "production");
    assert.equal(detectSupabaseProject({ SUPABASE_URL: "https://xixiqxoxrhgmwarczrfb.supabase.co" }), "development");
    // Domínio customizado/pooler: o ref vem do JWT da service role.
    assert.equal(detectSupabaseProject({ SUPABASE_URL: "https://db.mercadomind.com.br", SUPABASE_SERVICE_ROLE_KEY: fakeJwt({ ref: "dhgvskszxuhtbjldbkel", role: "service_role" }) }), "production");
    assert.equal(detectSupabaseProject({ SUPABASE_URL: "https://db.example", SUPABASE_SERVICE_ROLE_KEY: fakeJwt({ ref: "xixiqxoxrhgmwarczrfb" }) }), "development");
    assert.equal(detectSupabaseProject({ SUPABASE_URL: "https://db.example", SUPABASE_SERVICE_ROLE_KEY: "não-é-jwt" }), "unknown");
    assert.equal(supabaseProjectLabel({ SUPABASE_URL: "https://dhgvskszxuhtbjldbkel.supabase.co" }), "PRODUÇÃO (dhgvs)");
    assert.equal(resolveSetupMode({ SUPABASE_URL: "https://db.example", SUPABASE_SERVICE_ROLE_KEY: fakeJwt({ ref: "dhgvskszxuhtbjldbkel" }) }), "apply");
    assert.equal(resolveSetupMode({ SUPABASE_URL: "https://db.example" }), "dry-run");
    const env = readFileSync(new URL("../src/config/env.ts", import.meta.url), "utf8");
    assert.ok(env.includes("supabaseProjectLabel(process.env)"));
});

test("comentário do webhook avisa a tela pelo canal clickup-events (sem texto do comentário)", () => {
    const now = new Date("2026-10-23T01:00:00Z");
    assert.deepEqual(buildClickUpUpdatePayload("taskCommentPosted", "17tqameq1v5", null, now), {
        event: "taskCommentPosted", task_id: "17tqameq1v5", list_id: null, timestamp: "2026-10-23T01:00:00.000Z",
    });
    const source = readFileSync(new URL("../src/services/clickupWebhookJobService.ts", import.meta.url), "utf8");
    const commentBranch = source.slice(source.indexOf("if (COMMENT_EVENTS.has(job.event))"), source.indexOf('if (job.event === "taskDeleted")'));
    assert.ok(commentBranch.includes("this.broadcast(job.event, job.taskId, null)"));
    assert.ok(commentBranch.indexOf("handleWebhook") < commentBranch.indexOf("this.broadcast("));
    const front = readFileSync(new URL("../../src/components/operational/OperationalQueue.tsx", import.meta.url), "utf8");
    assert.ok(front.includes('invalidateQueries({ queryKey: ["task-comments", taskId] })'));
    for (const file of ["../src/worker.ts", "../src/commerceDailyWorker.ts"]) {
        assert.ok(readFileSync(new URL(file, import.meta.url), "utf8").includes("scheduleCommentWebhookSetupOnBoot()"), file);
    }
});
