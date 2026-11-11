import assert from "node:assert/strict";
import test from "node:test";
import { contractMovement, MovementContract } from "../../src/lib/contractMovement";

const c = (over: Partial<MovementContract> & { id: number }): MovementContract => ({
  storeName: `Loja ${over.id}`, mlTokenId: `t${over.id}`, format: "MRR", status: "ativo",
  startDate: "2026-10-01", endDate: "2027-01-01", renewalNumber: 0, renewalOutcome: null, previousContractId: null, ...over,
});
const TODAY = "2026-11-11";

test("entrou: só o primeiro contrato; renovação não conta", () => {
  const list = [
    c({ id: 1, startDate: "2026-11-03" }),
    c({ id: 2, mlTokenId: "t9", status: "renovado", startDate: "2026-08-01", endDate: "2026-11-01" }),
    c({ id: 3, mlTokenId: "t9", startDate: "2026-11-02", renewalNumber: 1, previousContractId: 2 }),
    c({ id: 4, startDate: "2026-10-20" }),
  ];
  const m = contractMovement(list, "2026-11-01", "2026-11-30", TODAY);
  assert.deepEqual(m.entries.map((e) => e.contractId), [1]);
  assert.equal(m.exits.length, 0); // o renovado tem sucessor: não saiu
});

test("saiu: cancelado pela data de cancelamento, não renovado e vencido sem renovar", () => {
  const list = [
    c({ id: 1, status: "cancelado", cancelledAt: "2026-11-05T13:00:00Z", cancelReason: "Sem resultado", endDate: "2027-02-01" }),
    c({ id: 2, renewalOutcome: "nao_renovado", renewalOutcomeReason: "Preço", endDate: "2026-11-20" }),
    c({ id: 3, endDate: "2026-11-08" }), // venceu, sem sucessor e sem negociação
    c({ id: 4, endDate: "2026-11-09", renewalOutcome: "em_negociacao" }), // em negociação: ainda não saiu
    c({ id: 5, status: "cancelado", cancelledAt: "2026-10-30", endDate: "2026-12-01" }), // fora do período
  ];
  const m = contractMovement(list, "2026-11-01", "2026-11-30", TODAY);
  assert.deepEqual(m.exits.map((e) => [e.contractId, e.kind]), [[1, "cancelado"], [3, "encerrado"], [2, "nao_renovado"]]);
  assert.equal(m.exits[0].reason, "Sem resultado");
  assert.deepEqual(m.exitsByKind, { cancelado: 1, nao_renovado: 1, encerrado: 1 });
});

test("conta clientes: dois contratos do mesmo cliente contam uma vez; saldo = entraram − saíram", () => {
  const list = [
    c({ id: 1, mlTokenId: "x", startDate: "2026-11-02" }),
    c({ id: 2, mlTokenId: "x", startDate: "2026-11-10" }),
    c({ id: 3, mlTokenId: null, storeName: "Loja Sem Token", status: "cancelado", cancelledAt: "2026-11-04", startDate: "2026-09-01" }),
    c({ id: 4, mlTokenId: null, storeName: "loja sem tóken", status: "cancelado", cancelledAt: "2026-11-06", startDate: "2026-09-01" }),
  ];
  const m = contractMovement(list, "2026-11-01", "2026-11-30", TODAY);
  assert.equal(m.entries.length, 1);
  assert.equal(m.entries[0].date, "2026-11-02");
  assert.equal(m.exits.length, 1); // sem ML: mesmo nome (sem acento e caixa) é o mesmo cliente; vale a saída mais recente
  assert.equal(m.exits[0].date, "2026-11-06");
  assert.equal(m.balance, 0);
});
