import { test } from "node:test";
import assert from "node:assert/strict";
import { baseHealth, clientLives, exitMonth, HealthContract } from "../src/services/baseHealthRules";

const c = (id: number, key: string, start: string, end: string, status: string, monthly = 2000, extra: Partial<HealthContract> = {}): HealthContract =>
  ({ id, clientKey: key, billing: "mensal", status, monthlyValue: monthly, totalValue: null, months: 3, startDate: start, endDate: end, cancelledAt: null, ...extra });

test("mês de saída: vencimento com 7 dias de folga conta no mês do vencimento", () => {
  assert.equal(exitMonth(0.9), 1);
  assert.equal(exitMonth(3.0), 3);
  assert.equal(exitMonth(3.2), 3);
  assert.equal(exitMonth(3.4), 4);
});

test("cliente com renovação é um cliente só; ativo não tem saída", () => {
  const lives = clientLives([
    c(1, "a", "2026-01-01", "2026-04-01", "renovado"),
    c(2, "a", "2026-04-01", "2026-10-01", "ativo"),
    c(3, "b", "2026-01-01", "2026-04-01", "encerrado"),
  ], "2026-07-01");
  assert.equal(lives.length, 2);
  assert.equal(lives.find((l) => l.key === "a")!.end, null);
  assert.equal(lives.find((l) => l.key === "b")!.end, "2026-04-01");
});

test("pré-pago: mensalidade = total ÷ meses; cancelado usa a data do cancelamento", () => {
  const [life] = clientLives([c(1, "x", "2026-01-01", "2026-07-01", "cancelado", 0, { billing: "pre_pago", totalValue: 6000, months: 3, cancelledAt: "2026-02-01" })], "2026-08-01");
  assert.equal(life.end, "2026-02-01");
  assert.ok(Math.abs(life.revenue - 6000 * (31 / 181)) < 1); // proporcional ao período do contrato
});

test("churn, LTV, pior mês e estabilidade", () => {
  const list: HealthContract[] = [];
  // 20 clientes: 6 saem no vencimento do 3º mês, 14 seguem ativos há 8 meses.
  for (let i = 0; i < 20; i++) list.push(c(i, `k${i}`, "2026-01-01", i < 6 ? "2026-04-01" : "2026-12-31", i < 6 ? "encerrado" : "ativo"));
  const h = baseHealth(list, "2026-09-01");
  assert.equal(h.clients, 20);
  assert.equal(h.churned, 6);
  assert.equal(h.worstMonth?.month, 3);
  assert.equal(h.worstMonth?.rate, 0.3);
  assert.equal(h.stableFrom, 4);
  assert.ok(h.churnMonthly > 0 && h.lifeMonths! > 0);
  assert.ok(Math.abs(h.ltv! - h.ticket * h.lifeMonths!) < h.ticket); // LTV = ticket × vida
  assert.equal(h.byMonth[2].reached, 20);
  assert.equal(h.byMonth[3].reached, 14);
});

test("sem saídas: churn zero e LTV indefinido", () => {
  const h = baseHealth([c(1, "a", "2026-01-01", "2026-12-31", "ativo")], "2026-03-01");
  assert.equal(h.churnMonthly, 0);
  assert.equal(h.lifeMonths, null);
  assert.equal(h.ltv, null);
  assert.equal(h.worstMonth, null);
});

test("pré-pago que terminou: receita = total pago, mesmo com meses quebrados", () => {
  const [life] = clientLives([c(1, "m", "2026-07-10", "2026-08-25", "encerrado", 0, { billing: "pre_pago", totalValue: 2300, months: 2 })], "2026-11-01");
  assert.ok(Math.abs(life.revenue - 2300) < 0.01);
  assert.ok(life.tenure > 1.4 && life.tenure < 1.6);
});
