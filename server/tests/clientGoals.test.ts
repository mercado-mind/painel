import { test } from "node:test";
import assert from "node:assert/strict";
import { assertMonth, cleanGoal, monthRange } from "../src/services/clientGoalsService";

test("metas: números, vírgula e vazio", () => {
  assert.deepEqual(cleanGoal({ revenue: "100000,5", ads_investment: 3000, roas: "", tacos: "5" }), { revenue: 100000.5, ads_investment: 3000, roas: null, tacos: 5 });
  assert.throws(() => cleanGoal({ tacos: 150 }));
  assert.throws(() => cleanGoal({ revenue: -1 }));
});

test("mês: corrente vai até ontem, passado vai até o último dia", () => {
  assert.deepEqual(monthRange("2026-11", "2026-11-22"), { from: "2026-11-01", to: "2026-11-22", daysInMonth: 30, daysElapsed: 22, isCurrentMonth: true });
  assert.deepEqual(monthRange("2026-10", "2026-11-22"), { from: "2026-10-01", to: "2026-10-31", daysInMonth: 31, daysElapsed: 31, isCurrentMonth: false });
  assert.throws(() => monthRange("2026-12", "2026-11-22"));
});

test("metas por mês: só aceita AAAA-MM válido, inclusive meses futuros", () => {
  assert.equal(assertMonth("2026-11"), "2026-11");
  assert.equal(assertMonth("2027-01"), "2027-01");
  for (const bad of [undefined, null, "", "2026-13", "2026-00", "2026-1", "26-11", "2026-11-01"]) assert.throws(() => assertMonth(bad), /Mês inválido/);
});
