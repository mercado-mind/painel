import assert from "node:assert/strict";
import test from "node:test";
import { RobotSettings } from "../src/services/robotSettings";

test("robô: sem a tabela de configuração, mantém o comportamento antigo (tudo ligado, criando tarefa)", async () => {
  RobotSettings.resetCache();
  assert.equal(await RobotSettings.masterOn(), true);
  assert.equal(await RobotSettings.on("COMPETITION"), true);
  assert.equal(await RobotSettings.createsTask("PRICE_DIVERGENCE"), true);
  assert.equal(await RobotSettings.num("FULL_INVENTORY_LOW_HEALTH", "health_below", 0.3), 0.3);
});
