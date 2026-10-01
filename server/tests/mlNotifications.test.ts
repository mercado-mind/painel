import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import { AddressInfo } from "node:net";
import { createMLNotificationRouter } from "../src/routes/mlNotificationRoutes";
import { createMLNotificationStore, isMLNotification, notificationKey } from "../src/services/mlNotificationInbox";

const payload = {
    _id: "event-123", resource: "/items/MLB123", user_id: 123,
    application_id: 456, topic: "items", attempts: 1,
    received: "2026-09-18T10:00:00.000Z", sent: "2026-09-18T10:00:01.000Z",
};

test("deduplication survives retries, isolates applications, and accepts legacy events", () => {
    assert.equal(notificationKey(payload), notificationKey({ ...payload, attempts: 2, sent: "2026-09-18T11:00:00Z" }));
    assert.notEqual(notificationKey(payload), notificationKey({ ...payload, application_id: 789 }));
    const legacy = { ...payload, _id: undefined };
    assert.ok(isMLNotification(legacy));
    assert.equal(notificationKey(legacy), notificationKey({ ...legacy, attempts: 3 }));
    assert.notEqual(notificationKey(legacy), notificationKey({ ...legacy, received: "2026-09-18T12:00:00Z" }));
});

test("validation rejects malformed identifiers and external resources", () => {
    assert.ok(isMLNotification(payload));
    for (const patch of [{ resource: "https://evil.test" }, { resource: "//evil.test" },
        { user_id: Number.MAX_SAFE_INTEGER + 1 }, { received: "invalid" }, { topic: "" }, { attempts: -1 }]) {
        assert.equal(isMLNotification({ ...payload, ...patch }), false);
    }
});

test("store uses atomic ignore-on-conflict without resetting an existing event", async () => {
    let row: any;
    const db = { from(table: string) {
        assert.equal(table, "ml_notification_inbox");
        return { upsert(value: any, options: any) {
            assert.deepEqual(options, { onConflict: "dedup_key", ignoreDuplicates: true });
            row = value;
            return { abortSignal: async () => ({ error: null }) };
        } };
    } };
    await createMLNotificationStore(db)(payload);
    assert.equal(row.seller_id, "123");
    assert.equal(row.status, undefined);
    assert.deepEqual(row.payload, payload);
    await assert.rejects(createMLNotificationStore({ from: () => ({ upsert: () => ({
        abortSignal: async () => ({ error: { code: "42P01" } }),
    }) }) })(payload));
});

test("HTTP receipt validates configuration and body, awaits storage, and reports failures", async (t) => {
    let fail = false;
    let ids = "456";
    let writes = 0;
    const app = express();
    app.use("/api/webhooks/mercado-livre", createMLNotificationRouter(async () => {
        await new Promise(resolve => setTimeout(resolve, 10));
        if (fail) throw new Error("offline");
        writes++;
    }, () => ids));
    const server = app.listen(0, "127.0.0.1");
    await new Promise<void>(resolve => server.once("listening", resolve));
    t.after(() => new Promise<void>((resolve, reject) => server.close(err => err ? reject(err) : resolve())));
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/webhooks/mercado-livre`;
    const post = (body: unknown) => fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    assert.equal((await fetch(url)).status, 200);
    assert.equal((await post(payload)).status, 200);
    assert.equal(writes, 1);
    assert.equal((await post({})).status, 400);
    assert.equal((await post({ ...payload, application_id: 789 })).status, 403);
    assert.equal((await post({ ...payload, extra: "x".repeat(33000) })).status, 413);
    assert.equal((await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{" })).status, 400);
    ids = "";
    assert.equal((await post(payload)).status, 503);
    ids = "456";
    fail = true;
    assert.equal((await post(payload)).status, 503);
    assert.equal(writes, 1);
});
