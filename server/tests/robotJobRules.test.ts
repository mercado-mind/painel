import test from "node:test";
import assert from "node:assert/strict";
import { ROBOT_REQUEUE, robotRequeueDelay } from "../src/services/robotJobRules";

const now = Date.parse("2026-11-05T06:30:00Z");
const fresh = now - 10 * 60_000;
const noJitter = () => 0;

test("cliente ocupado e limite do ML voltam para a fila sem gastar tentativa", () => {
    assert.equal(robotRequeueDelay(new Error("Cliente abc ocupado; retry via BullMQ."), fresh, now, noJitter), ROBOT_REQUEUE.busyDelayMs);
    assert.equal(robotRequeueDelay(Object.assign(new Error("Orçamento global do Mercado Livre indisponível."), { code: "ML_GATEWAY_WAIT_TIMEOUT" }), fresh, now, noJitter), ROBOT_REQUEUE.gatewayDelayMs);
    assert.equal(robotRequeueDelay(new Error("Orçamento global do Mercado Livre indisponível."), fresh, now, noJitter), ROBOT_REQUEUE.gatewayDelayMs);
});

test("outros erros e lotes com mais de 6 horas seguem como falha normal", () => {
    assert.equal(robotRequeueDelay(new Error("Request failed with status code 500"), fresh, now), null);
    assert.equal(robotRequeueDelay(new Error("Cliente abc ocupado; retry via BullMQ."), now - 7 * 3_600_000, now), null);
});

test("espera com folga aleatória para não voltarem todos juntos", () => {
    const d = robotRequeueDelay(new Error("Cliente abc ocupado; retry via BullMQ."), fresh, now, () => 1)!;
    assert.equal(d, ROBOT_REQUEUE.busyDelayMs + ROBOT_REQUEUE.jitterMs);
});

test("auditoria geral com check derrubado pelo limite do ML é reagendada", () => {
    const err = new Error("Orçamento global do Mercado Livre indisponível na auditoria (catalog, fullInventory); reagendando.");
    assert.equal(robotRequeueDelay(err, fresh, now, noJitter), ROBOT_REQUEUE.gatewayDelayMs);
});

test("robô só roda para Gestão e Publicidade", async () => {
    const { isRobotPlan } = await import("../src/services/robotJobRules");
    for (const p of ["Gestão", "gestao", " Publicidade ", "PUBLICIDADE"]) assert.equal(isRobotPlan(p), true, p);
    for (const p of ["White Label", "Pesquisa de mercado", null, "", undefined]) assert.equal(isRobotPlan(p), false, String(p));
});
