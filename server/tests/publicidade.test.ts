import assert from "node:assert/strict";
import test from "node:test";
import { BLOCOS_LISTA, FONTES, FRENTES, REGUA_CAMPOS, REGUA_PADRAO, aplicarMudanca, efetiva, registrarHist, rotuloCampo } from "../src/services/publicidade/config";
import { comparativo, resumoDaColeta, rodadasValidas } from "../src/services/publicidade/coleta";

test("as 4 frentes, na ordem pedida, e ids de bloco únicos", () => {
    assert.deepEqual(FRENTES.map(f => f.key), ["reestruturacao", "otimizacao-semanal", "acompanhamento-diario", "relatorio-semanal"]);
    const ids = BLOCOS_LISTA.map(b => b.id);
    assert.equal(new Set(ids).size, ids.length);
    const fontes = new Set(FONTES.map(f => f.id));
    for (const b of BLOCOS_LISTA) for (const f of b.fontes) assert.ok(fontes.has(f), `fonte ${f} de ${b.id} não existe`);
});

test("régua padrão = o que já foi decidido (SOP revisado)", () => {
    assert.equal(REGUA_PADRAO.roasConta, 10);
    assert.equal(REGUA_PADRAO.acosMax, 10);
    assert.equal(REGUA_PADRAO.tacosMax, 5);
    assert.equal(REGUA_PADRAO.cpcPctPreco, 1);
    assert.equal(REGUA_PADRAO.conversaoMin, 4);
    assert.deepEqual([REGUA_PADRAO.visRoasMin, REGUA_PADRAO.visRoasMax, REGUA_PADRAO.cresRoasMin, REGUA_PADRAO.cresRoasMax, REGUA_PADRAO.rentRoasMin], [3, 5, 5, 10, 10]);
    const campos = REGUA_CAMPOS.flatMap(g => g.campos.map(c => c.k)).sort();
    assert.deepEqual(campos, Object.keys(REGUA_PADRAO).sort(), "todo número da régua tem campo na tela");
});

test("sem nada salvo, vale o padrão; lista personalizada (até vazia) vale por cima", () => {
    const a = efetiva({});
    assert.equal(a.regua.roasConta, 10);
    assert.deepEqual(a.personalizados, []);
    const b = efetiva({ regua: { roasConta: 12 }, listas: { "otm-matriz": [], "desconhecido": ["x"] } });
    assert.equal(b.regua.roasConta, 12);
    assert.deepEqual(b.listas["otm-matriz"], []);
    assert.equal(b.listas["desconhecido"], undefined);
    assert.deepEqual(b.personalizados.sort(), ["otm-matriz", "regua.roasConta"]);
});

test("aplicarMudanca valida faixa, bloco, tamanho e de/até; null volta ao padrão", () => {
    assert.ok("error" in aplicarMudanca({}, { regua: { roasConta: 999 } }));
    assert.ok("error" in aplicarMudanca({}, { regua: { inventado: 1 } }));
    assert.ok("error" in aplicarMudanca({}, { listas: { "nao-existe": ["a"] } }));
    assert.ok("error" in aplicarMudanca({}, { listas: { "otm-matriz": ["x".repeat(801)] } }));
    assert.ok("error" in aplicarMudanca({}, { regua: { visRoasMin: 8 } }), "de maior que até");
    assert.ok("error" in aplicarMudanca({}, {}));
    const ok = aplicarMudanca({}, { regua: { roasConta: "12,5".replace(",", ".") }, listas: { "otm-matriz": [" a ", "", "b"] } }) as any;
    assert.equal(ok.salva.regua.roasConta, 12.5);
    assert.deepEqual(ok.salva.listas["otm-matriz"], ["a", "b"]);
    assert.deepEqual(ok.campos.sort(), ["otm-matriz", "regua.roasConta"]);
    const volta = aplicarMudanca(ok.salva, { regua: { roasConta: null }, listas: { "otm-matriz": null } }) as any;
    assert.deepEqual(efetiva(volta.salva).personalizados, []);
});

test("histórico guarda os 100 mais recentes e os rótulos são legíveis", () => {
    let h: any[] = [];
    for (let i = 0; i < 105; i++) h = registrarHist(h, "a@b", ["regua.roasConta"], new Date(2026, 11, 3, 0, i));
    assert.equal(h.length, 100);
    assert.equal(rotuloCampo("regua.roasConta"), "ROAS bom acima de");
    assert.equal(rotuloCampo("otm-matriz"), "Otimização semanal › Matriz de causa-raiz (ACOS alto)");
});

test("coleta: linha de dia anterior não conta como do dia", () => {
    const agora = new Date("2026-12-03T15:00:00Z");
    const linha = (janela: string, date_to: string, status: string) => ({ owner_id: "a", janela, date_from: "2026-11-26", date_to, status, error: null, warnings: [], duration_ms: 1, collected_at: `${date_to}T13:40:00Z`, totals: null, coverage: null });
    const out = resumoDaColeta([linha("7d", "2026-12-02", "completo"), linha("30d", "2026-12-01", "completo"), linha("d1", "2026-12-02", "erro")], new Map([["a", "Loja A"]]), agora);
    assert.equal(out.ontem, "2026-12-02");
    assert.equal(out.contas[0].janelas["30d"].doDia, false);
    assert.deepEqual({ c: out.resumo.completasDoDia, e: out.resumo.errosDoDia, a: out.resumo.antigas }, { c: 1, e: 1, a: 1 });
});

test("comparativo junta as janelas por anúncio e usa a janela curta para o status atual", () => {
    const m = (cost: number) => ({ impressions: 0, clicks: 10, cost, cpc: cost / 10, units: 1, revenue: cost * 5, roas: 5, acos: 20, cvr: 10 });
    const ad = (status: string, campanha: string, cost: number) => ({ item_id: "MLB1", mlb_id: "MLB1", title: "Item", status, campaign_id: campanha, campaign_name: campanha, metrics: m(cost) });
    const linha = (janela: string, a: any) => ({ janela, date_from: "x", date_to: "y", status: "completo", error: null, warnings: [], collected_at: "z", payload: { ads: [a], campaigns: [{ id: a.campaign_id, name: a.campaign_id, status: "active", strategy: null, roas_target: 10, budget: 20, metrics: m(a.metrics.cost) }], totals: null, coverage: null } });
    const out = comparativo([linha("30d", ad("active", "A", 100)), linha("7d", ad("paused", "B", 20))] as any);
    assert.equal(out.anuncios.length, 1);
    assert.equal(out.anuncios[0].status, "paused");
    assert.equal(out.anuncios[0].campaign_id, "B");
    assert.equal(out.anuncios[0].j["30d"].cost, 100);
    assert.equal(out.anuncios[0].j["7d"].cost, 20);
    assert.equal(out.campanhas.length, 2);
});

test("rodadas: ignora lixo, ordena da mais recente e limita a 60", () => {
    const r = rodadasValidas([null, { inicio: "2026-12-01T13:40:00Z" }, { inicio: "2026-12-03T13:40:00Z" }, { x: 1 }]);
    assert.deepEqual(r.map(x => x.inicio), ["2026-12-03T13:40:00Z", "2026-12-01T13:40:00Z"]);
    assert.deepEqual(rodadasValidas("nada"), []);
});
