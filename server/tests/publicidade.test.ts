import assert from "node:assert/strict";
import test from "node:test";
import { BASE_COMUM, CICLO, COMPARATIVO, FONTES, FRENTES, todosOsIds } from "../src/services/publicidade/base";
import { aplicarRevisao, resumoDaColeta } from "../src/services/publicidade/revisao";

const todosItens = () => [
    ...CICLO,
    ...[...BASE_COMUM, ...COMPARATIVO].flatMap(b => b.itens),
    ...FRENTES.flatMap(f => f.blocos.flatMap(b => b.itens)),
];

test("base: as 4 frentes existem, na ordem pedida", () => {
    assert.deepEqual(FRENTES.map(f => f.key), ["reestruturacao", "otimizacao-semanal", "acompanhamento-diario", "relatorio-semanal"]);
});

test("base: ids únicos e toda fonte citada existe", () => {
    const itens = todosItens();
    const ids = itens.map(i => i.id);
    assert.equal(new Set(ids).size, ids.length, "id repetido");
    const fontes = new Set(FONTES.map(f => f.id));
    for (const it of itens) for (const f of it.fontes || []) assert.ok(fontes.has(f), `fonte ${f} citada em ${it.id} não existe`);
    assert.equal(new Set(FONTES.map(f => f.id)).size, FONTES.length);
});

test("base: toda frente tem como chega, entradas, raciocínio, saídas, comparação e lacunas", () => {
    for (const f of FRENTES) {
        const sufixos = f.blocos.map(b => b.id.split("-").slice(1).join("-"));
        for (const s of ["gatilho", "entradas", "raciocinio", "saidas", "comparar", "lacunas"]) assert.ok(sufixos.includes(s), `${f.key} sem ${s}`);
    }
});

test("base: régua segue o SOP revisado (visibilidade 3 a 5; TACOS abaixo de 5%)", () => {
    const txt = (id: string) => todosItens().find(i => i.id === id)!.texto;
    assert.match(txt("funil-vis"), /3 a 5/);
    assert.match(txt("regua-tacos"), /abaixo de 5%/);
    assert.match(txt("regua-acos"), /até 10%/);
});

test("revisão: só ids da base; corrigir e dúvida exigem nota; vazio limpa", () => {
    const ids = todosOsIds(), agora = new Date("2026-12-03T18:00:00Z");
    assert.deepEqual(aplicarRevisao({}, { id: "nao-existe", status: "ok" }, ids, "a@b", agora), { error: "Item desconhecido." });
    assert.ok("error" in aplicarRevisao({}, { id: "regua-roas", status: "corrigir" }, ids, "a@b", agora));
    assert.ok("error" in aplicarRevisao({}, { id: "regua-roas", status: "aprovado" }, ids, "a@b", agora));
    const r1 = aplicarRevisao({}, { id: "regua-roas", status: "ok" }, ids, "a@b", agora) as any;
    assert.deepEqual(r1.revisoes["regua-roas"], { status: "ok", nota: "", por: "a@b", em: agora.toISOString() });
    const r2 = aplicarRevisao(r1.revisoes, { id: "fonte:SOP-OTM", status: "duvida", nota: "confirmar versão" }, ids, "a@b", agora) as any;
    assert.equal(Object.keys(r2.revisoes).length, 2);
    const r3 = aplicarRevisao(r2.revisoes, { id: "regua-roas", status: null }, ids, "a@b", agora) as any;
    assert.deepEqual(Object.keys(r3.revisoes), ["fonte:SOP-OTM"]);
});

test("coleta: linha de dia anterior não conta como do dia", () => {
    const agora = new Date("2026-12-03T15:00:00Z"); // ontem (SP) = 02/12
    const linha = (janela: string, date_to: string, status: string) => ({ owner_id: "a", janela, date_from: "2026-11-26", date_to, status, error: null, warnings: [], duration_ms: 1, collected_at: `${date_to}T13:40:00Z`, totals: { campaigns: { cost: 10 }, ads: { cost: 9 } }, coverage: { cost_pct: 90, revenue_pct: 95 } });
    const out = resumoDaColeta([linha("7d", "2026-12-02", "completo"), linha("30d", "2026-12-01", "completo"), linha("d1", "2026-12-02", "erro")], new Map([["a", "Loja A"]]), agora);
    assert.equal(out.ontem, "2026-12-02");
    assert.equal(out.contas[0].cliente, "Loja A");
    assert.equal(out.contas[0].janelas["7d"].doDia, true);
    assert.equal(out.contas[0].janelas["30d"].doDia, false);
    assert.deepEqual({ c: out.resumo.completasDoDia, e: out.resumo.errosDoDia, a: out.resumo.antigas }, { c: 1, e: 1, a: 1 });
});
