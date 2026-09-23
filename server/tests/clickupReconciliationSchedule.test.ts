import assert from "node:assert/strict";
import test from "node:test";
import { isSundayInSaoPaulo } from "../src/utils/clickupReconciliationSchedule";

test("detecta domingo usando o calendário de São Paulo", () => {
    assert.equal(isSundayInSaoPaulo(new Date("2026-09-20T13:27:00Z")), true);
    assert.equal(isSundayInSaoPaulo(new Date("2026-09-21T13:27:00Z")), false);
});

test("respeita a virada local, sem usar apenas o dia UTC", () => {
    assert.equal(isSundayInSaoPaulo(new Date("2026-09-21T01:30:00Z")), true);
});
