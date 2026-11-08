import test from "node:test";
import assert from "node:assert/strict";
import { listingSyncView } from "../src/services/listingSyncStatus";

const now = Date.parse("2026-11-08T12:00:00Z");
const job = (status: string, minutesAgo: number, extra: object = {}) => ({ id: "j", status: status as any, created_at: new Date(now - minutesAgo * 60_000).toISOString(), updated_at: new Date(now - minutesAgo * 60_000).toISOString(), ...extra });

test("andamento igual ao painel: rodando, concluída, falha, travada e parada", () => {
    assert.deepEqual(listingSyncView({ sync_status: "syncing", sync_progress: 42 }, job("processing", 1), now), { status: "syncing", progress: 42, stalled: false, job_id: "j" });
    assert.equal(listingSyncView({ sync_progress: 0 }, job("queued", 1), now).progress, 1);
    assert.equal(listingSyncView({ sync_status: "idle" }, job("completed", 2), now).status, "completed");
    assert.equal(listingSyncView({ sync_status: "idle" }, job("completed", 30), now).status, "idle");
    assert.equal(listingSyncView(null, job("failed", 1, { error_message: "x" }), now).message, "x");
    assert.equal(listingSyncView({}, job("queued", 61), now).stalled, true);
    assert.equal(listingSyncView({ sync_status: "syncing" }, null, now).status, "error");
    assert.deepEqual(listingSyncView(null, null, now), { status: "idle", progress: 0 });
});
