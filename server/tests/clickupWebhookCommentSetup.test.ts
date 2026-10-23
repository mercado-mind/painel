import assert from "node:assert/strict";
import test from "node:test";
import {
    ensureCommentWebhookEvents,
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

const panel = (events: string[]): WebhookInfo => ({ id: "w1", endpoint: "https://painel.example/api/clickup/webhook", events, status: "active" });
const CURRENT = ["taskCreated", "taskUpdated", "taskDeleted", "taskStatusUpdated", "taskDueDateUpdated"];

test("faltam os 2 eventos: acrescenta mantendo os atuais na ordem", async () => {
    const ctx = setup([panel(CURRENT), { id: "w2", endpoint: "https://outro/x", events: ["taskCreated"] }], PROD_ENV);
    const result = await ensureCommentWebhookEvents(ctx.deps);
    assert.equal(result.outcome, "updated");
    assert.deepEqual(ctx.updates, [{ id: "w1", events: [...CURRENT, "taskCommentPosted", "taskCommentUpdated"] }]);
    assert.ok(ctx.limiterCalls() >= 2);
    assert.ok(ctx.logs.every((line) => !line.includes("k\"") && !line.includes("CHAVE_CLICKUP=")));
});

test("falta 1 evento: acrescenta só o que falta", async () => {
    const ctx = setup([panel([...CURRENT, "taskCommentPosted"])], PROD_ENV);
    await ensureCommentWebhookEvents(ctx.deps);
    assert.deepEqual(ctx.updates[0].events, [...CURRENT, "taskCommentPosted", "taskCommentUpdated"]);
});

test("falta 0 evento (ou '*'): não altera nada", async () => {
    const ctx = setup([panel([...CURRENT, "taskCommentUpdated", "taskCommentPosted"])], PROD_ENV);
    assert.equal((await ensureCommentWebhookEvents(ctx.deps)).outcome, "already-subscribed");
    assert.equal(ctx.updates.length, 0);
    assert.deepEqual(mergeCommentEvents(["*"]), { events: ["*"], missing: [] });
});

test("flag desligada não aplica; homologação/dev sem flag só registra o que falta", async () => {
    const off = setup([panel(CURRENT)], { ...PROD_ENV, CLICKUP_ENABLE_COMMENT_EVENTS: "false" });
    assert.equal((await ensureCommentWebhookEvents(off.deps)).outcome, "disabled");
    assert.equal(off.updates.length, 0);
    const dev = setup([panel(CURRENT)], DEV_ENV);
    const result = await ensureCommentWebhookEvents(dev.deps);
    assert.equal(result.outcome, "missing");
    assert.equal(dev.updates.length, 0);
    assert.ok(dev.logs.some((line) => line.includes("faltam os eventos taskCommentPosted, taskCommentUpdated")));
    assert.equal(resolveSetupMode(PROD_ENV), "apply");
    assert.equal(resolveSetupMode({ ...DEV_ENV, CLICKUP_ENABLE_COMMENT_EVENTS: "true" }), "apply");
    // Diagnóstico forçado nunca aplica, mesmo em produção.
    const diag = setup([panel(CURRENT)], PROD_ENV);
    assert.equal((await ensureCommentWebhookEvents(diag.deps, { forceDryRun: true })).outcome, "missing");
    assert.equal(diag.updates.length, 0);
});

test("nunca cria webhook nem mexe quando não há exatamente 1 webhook do painel", async () => {
    const none = setup([{ id: "w9", endpoint: "https://outro/hook", events: [] }], PROD_ENV);
    assert.equal((await ensureCommentWebhookEvents(none.deps)).outcome, "not-found");
    const two = setup([panel(CURRENT), { ...panel(CURRENT), id: "w3" }], PROD_ENV);
    assert.equal((await ensureCommentWebhookEvents(two.deps)).outcome, "not-found");
    assert.equal(none.updates.length + two.updates.length, 0);
    const byId = setup([panel(CURRENT), { ...panel(CURRENT), id: "w3" }], { ...PROD_ENV, CLICKUP_WEBHOOK_ID: "w3" });
    await ensureCommentWebhookEvents(byId.deps);
    assert.equal(byId.updates[0].id, "w3");
});

test("falha da API não quebra o boot: 3 tentativas e resultado 'failed'", async () => {
    let calls = 0;
    const ctx = setup([], PROD_ENV, {
        api: {
            async listWebhooks() { calls += 1; throw Object.assign(new Error("boom"), { response: { status: 500 } }); },
            async updateWebhook() { throw new Error("não deveria"); },
        },
    });
    const result = await ensureCommentWebhookEvents(ctx.deps);
    assert.deepEqual(result, { outcome: "failed", error: "HTTP 500" });
    assert.equal(calls, 3);
    assert.equal(ctx.held.size, 0); // lock liberado
    // Também não lança se o lock (Redis) falhar.
    const broken = setup([panel(CURRENT)], PROD_ENV, { lock: { async tryAcquire() { throw new Error("redis"); }, async release() {} } });
    assert.equal((await ensureCommentWebhookEvents(broken.deps)).outcome, "failed");
});

test("lock impede execução dupla em paralelo", async () => {
    const ctx = setup([panel(CURRENT)], PROD_ENV);
    ctx.held.add("test:clickup-webhook-comment-setup");
    assert.equal((await ensureCommentWebhookEvents(ctx.deps)).outcome, "locked");
    assert.equal(ctx.updates.length, 0);
    ctx.held.clear();
    const [a, b] = await Promise.all([ensureCommentWebhookEvents(ctx.deps), ensureCommentWebhookEvents(ctx.deps)]);
    assert.deepEqual([a.outcome, b.outcome].sort(), ["locked", "updated"]);
    assert.equal(ctx.updates.length, 1);
});

import { pickByRecentEvents } from "../src/services/clickupWebhookCommentSetup";
import { detectSupabaseProject, supabaseProjectLabel } from "../src/config/supabaseProject";
import { buildClickUpUpdatePayload } from "../src/services/clickupRealtimePayload";
import { readFileSync } from "node:fs";

const PROD_HOOK = "4045b0d7-f5e9-49d8-aff5-b98447c827f7";
const fakeJwt = (payload: object) => `x.${Buffer.from(JSON.stringify(payload)).toString("base64url")}.y`;

test("vários webhooks do painel: escolhe o que mais recebeu eventos no banco", async () => {
    const hooks = [
        { id: "dev-hook", endpoint: "https://homolog.example/api/clickup/webhook", events: [...CURRENT] },
        { id: PROD_HOOK, endpoint: "https://painel.example/api/clickup/webhook", events: [...CURRENT] },
    ];
    const ctx = setup(hooks, PROD_ENV, { recentEventCounts: async () => ({ [PROD_HOOK]: 3473, "dev-hook": 12 }) });
    const result = await ensureCommentWebhookEvents(ctx.deps);
    assert.equal(result.outcome, "updated");
    assert.equal(ctx.updates[0].id, PROD_HOOK);
    assert.deepEqual(ctx.updates[0].events, [...CURRENT, "taskCommentPosted", "taskCommentUpdated"]);
    // Sem eventos ou empate: não altera e explica o motivo.
    const none = setup(hooks, PROD_ENV, { recentEventCounts: async () => ({}) });
    const noneResult = await ensureCommentWebhookEvents(none.deps);
    assert.equal(noneResult.outcome, "not-found");
    assert.equal(none.updates.length, 0);
    assert.ok(none.logs.some((line) => line.includes("nenhum candidato recebeu eventos recentes")));
    assert.equal(pickByRecentEvents(hooks, { [PROD_HOOK]: 5, "dev-hook": 5 }).webhook, null);
});

test("endpoint diferente do esperado: usa o webhook que entrega eventos neste banco", async () => {
    const hooks = [{ id: PROD_HOOK, endpoint: "https://api.example/hooks/clickup", events: [...CURRENT] }, { id: "outro", endpoint: "https://x/y", events: [] }];
    const ctx = setup(hooks, PROD_ENV, { recentEventCounts: async () => ({ [PROD_HOOK]: 10 }) });
    assert.equal((await ensureCommentWebhookEvents(ctx.deps)).outcome, "updated");
    assert.equal(ctx.updates[0].id, PROD_HOOK);
    const empty = setup([], PROD_ENV);
    const result = await ensureCommentWebhookEvents(empty.deps);
    assert.equal(result.outcome, "not-found");
    assert.ok(empty.logs.some((line) => line.includes("não enxerga nenhum webhook")));
});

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
    const front = readFileSync(new URL("../../src/pages/OperationalControl.tsx", import.meta.url), "utf8");
    assert.ok(front.includes('invalidateQueries({ queryKey: ["task-comments", taskId] })'));
    for (const file of ["../src/worker.ts", "../src/commerceDailyWorker.ts"]) {
        assert.ok(readFileSync(new URL(file, import.meta.url), "utf8").includes("scheduleCommentWebhookSetupOnBoot()"), file);
    }
});
