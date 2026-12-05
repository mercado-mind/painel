import assert from "node:assert/strict";
import test from "node:test";
import { REGUA_PADRAO } from "../src/services/publicidade/config";
import { classificar, etapaDaCampanha } from "../src/services/publicidade/sinais";

const m = (cost: number, revenue: number, clicks: number, units: number) => ({ cost, revenue, clicks, units, impressions: 0 });
const camp = (id: string, name: string, roas: number, budget: number, j: any = {}) => ({ id, name, status: "active", roas_target: roas, budget, j });
const ad = (id: string, campaign_id: string, campaign_name: string, j: any, status = "ACTIVE") => ({ item_id: id, mlb_id: id, title: `Item ${id}`, status, campaign_id, campaign_name, j });
const ids = (r: ReturnType<typeof classificar>, chave: string) => (r.anuncios.find(a => a.chave === chave)?.sinais || []).map(s => s.id);

test("etapa pelo nome e, sem nome, pela faixa do ROAS objetivo", () => {
    assert.equal(etapaDaCampanha("Visibilidade (Curva C)", 5, REGUA_PADRAO), "visibilidade");
    assert.equal(etapaDaCampanha("Campanha Rentabilidade", 12, REGUA_PADRAO), "rentabilidade");
    assert.equal(etapaDaCampanha("Incubadora", 20, REGUA_PADRAO), "incubadora");
    assert.equal(etapaDaCampanha("Black", 8, REGUA_PADRAO), "crescimento");
});

test("caso GSA: 56 cliques sem venda marca S2; anúncio no início só com 50", () => {
    const camps = [camp("1", "Visibilidade", 5.5, 35), camp("2", "Incubadora", 20, 10)];
    const ads = [
        ad("A", "2", "Incubadora", { "30d": m(221, 0, 56, 0), "7d": m(157, 0, 33, 0) }),
        ad("B", "1", "Visibilidade", { "30d": m(40, 0, 40, 0), "7d": m(40, 0, 40, 0) }),
        ad("C", "1", "Visibilidade", { "30d": m(60, 0, 55, 0), "7d": m(60, 0, 55, 0) }),
    ];
    const r = classificar(ads, camps, REGUA_PADRAO, () => null, { fat30: null, fat7: null });
    assert.ok(ids(r, "A").includes("S2"));
    assert.ok(!ids(r, "B").includes("S2"), "anúncio no início com 40 cliques ainda está na folga");
    assert.ok(ids(r, "C").includes("S2"));
});

test("CPC acima de 1% do preço; em visibilidade vendendo vira observação consciente", () => {
    const camps = [camp("1", "Crescimento", 8, 30), camp("2", "Visibilidade", 4, 30)];
    const ads = [
        ad("A", "1", "Crescimento", { "30d": m(100, 900, 50, 3), "7d": m(60, 500, 30, 2) }),
        ad("B", "2", "Visibilidade", { "30d": m(100, 900, 50, 3), "7d": m(60, 500, 30, 2) }),
    ];
    const r = classificar(ads, camps, REGUA_PADRAO, () => ({ price: 150, estoque: 5 }), { fat30: null, fat7: null });
    const a = r.anuncios.find(x => x.chave === "A")!.sinais.find(s => s.id === "S1")!;
    const b = r.anuncios.find(x => x.chave === "B")!.sinais.find(s => s.id === "S1")!;
    assert.equal(a.tom, "warn");
    assert.equal(b.tom, "info");
    assert.equal(r.cobertura.comPreco, 2);
});

test("piorando, pronto para subir, fora de campanha e sem estoque", () => {
    const camps = [camp("1", "Crescimento (Curva B)", 14, 45), camp("2", "Visibilidade", 5, 35)];
    const ads = [
        ad("P", "1", "Crescimento", { "30d": m(100, 1000, 100, 10), "7d": m(50, 350, 40, 3) }),
        ad("S", "2", "Visibilidade", { "30d": m(80, 600, 60, 5), "7d": m(30, 300, 30, 3) }),
        ad("F", "", "", { "30d": m(4306, 71343, 2922, 900) }, "IDLE"),
        ad("E", "1", "Crescimento", { "30d": m(195, 2629, 256, 9) }, "EMPTY"),
    ];
    const r = classificar(ads, camps, REGUA_PADRAO, () => null, { fat30: null, fat7: null });
    assert.ok(ids(r, "P").includes("S5"));
    assert.ok(ids(r, "S").includes("S6"));
    assert.ok(ids(r, "F").includes("S7"));
    assert.ok(ids(r, "E").includes("S8"));
    const comEstoque = classificar(ads, camps, REGUA_PADRAO, a => (a.item_id === "E" ? { price: 50, estoque: 29 } : null), { fat30: null, fat7: null });
    assert.equal(comEstoque.anuncios.find(a => a.chave === "E")!.sinais.find(s => s.id === "S8")!.rotulo, "Sem anúncio ativo");
    const zerado = classificar(ads, camps, REGUA_PADRAO, a => (a.item_id === "E" ? { price: 50, estoque: 0 } : null), { fat30: null, fat7: null });
    assert.equal(zerado.anuncios.find(a => a.chave === "E")!.sinais.find(s => s.id === "S8")!.rotulo, "Sem estoque");
});

test("conta: TACOS acima e campanha limitada pelo orçamento", () => {
    const camps = [camp("1", "Rentabilidade", 12, 85, { "30d": m(1399, 13685, 6583, 245), "7d": m(572, 4696, 2248, 84) })];
    const r = classificar([], camps, REGUA_PADRAO, () => null, { fat30: 29879, fat7: 7878 });
    assert.ok(r.conta.some(s => s.rotulo === "TACOS acima"));
    assert.ok(r.campanhas[0].sinais.some(s => s.id === "S9"));
});

test("CPC na margem (até 20% acima) só vira sinal com ACOS alto", () => {
    const camps = [camp("1", "Crescimento", 8, 30)];
    // preço 50 → limite 0,50; margem até 0,60. CPC 0,55 nos dois.
    const ads = [
        ad("OK", "1", "Crescimento", { "30d": m(55, 1100, 100, 10), "7d": m(27.5, 550, 50, 5) }),   // ACOS 5%: tolera
        ad("ALTO", "1", "Crescimento", { "30d": m(55, 300, 100, 3), "7d": m(27.5, 183, 50, 2) }),    // ACOS 15%: sinal
        ad("FORA", "1", "Crescimento", { "30d": m(70, 1400, 100, 10), "7d": m(35, 700, 50, 5) }),    // CPC 0,70: fora da margem
    ];
    const r = classificar(ads, camps, REGUA_PADRAO, () => ({ price: 50, estoque: 10 }), { fat30: null, fat7: null });
    assert.ok(!ids(r, "OK").includes("S1"));
    assert.equal(r.anuncios.find(a => a.chave === "ALTO")!.sinais.find(s => s.id === "S1")!.rotulo, "CPC na margem com ACOS alto");
    assert.equal(r.anuncios.find(a => a.chave === "FORA")!.sinais.find(s => s.id === "S1")!.rotulo, "CPC acima do ideal");
});
