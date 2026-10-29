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

import { marketingJobId } from "../src/queues/marketingQueue";

test("fila de Marketing: ID do pedido sem ':' (o BullMQ recusa) e sem duplicar o mesmo pedido", () => {
  const id = marketingJobId({ kind: "meta", since: "2026-10-01", until: "2026-10-30", force: true });
  assert.equal(id.includes(":"), false);
  assert.equal(id, marketingJobId({ kind: "meta", since: "2026-10-01", until: "2026-10-30", force: true }));
  assert.notEqual(id, marketingJobId({ kind: "meta", since: "2026-10-01", until: "2026-10-30" }));
});
