import assert from "node:assert/strict";
import test from "node:test";
import { gruposParaResolver, precoEstoqueDoGrupo } from "../src/services/publicidade/itens";

const ad = (gid: string, item: string, cost: number, campaign_id = "1", status = "ACTIVE") => ({ ad_group_id: gid, item_id: item, campaign_id, status, metrics: { cost } });

test("só resolve grupo relevante, desconhecido e não resolvido nos últimos 7 dias; mais gasto primeiro", () => {
    const ads = [
        ad("g1", "MLB111", 50),                 // MLB conhecido no painel: não precisa
        ad("g2", "8873589106761617", 10),       // família: precisa
        ad("g3", "MLB2118035985", 300),         // produto de catálogo: precisa
        ad("g4", "999", 0, "0", "IDLE"),        // sem gasto e fora de campanha: não precisa
        ad("g5", "555", 0, "1", "ACTIVE"),      // ativo em campanha sem gasto: precisa
        ad("g6", "777", 80),                    // resolvido recentemente: não precisa
    ];
    const r = gruposParaResolver(ads, new Set(["MLB111"]), new Set(["g6"]));
    assert.deepEqual(r.map(g => g.ad_group_id), ["g3", "g2", "g5"]);
    assert.equal(gruposParaResolver(ads, new Set(), new Set(), 1).length, 1);
});

test("preço do grupo: o do painel primeiro, senão o do Ads; vários MLBs → o menor; estoque somado", () => {
    const lst = new Map([["MLB1", { price: 50, estoque: 3 }], ["MLB2", { price: 45, estoque: 7 }]]);
    const r = precoEstoqueDoGrupo([{ item_id: "MLB1", price: 99 }, { item_id: "MLB2", price: null }], m => lst.get(m));
    assert.equal(r.price, 45); assert.equal(r.estoque, 10);
    const s = precoEstoqueDoGrupo([{ item_id: "MLB9", price: 30 }], () => undefined);
    assert.equal(s.price, 30); assert.equal(s.estoque, null);
    assert.equal(precoEstoqueDoGrupo([], () => undefined).price, null);
});
