import assert from "node:assert/strict";
import test from "node:test";
import { diferencas, montarEstado, proximaFoto } from "../src/services/publicidade/foto";

const payload = (camps: any[], ads: any[]) => ({ campaigns: camps, ads });
const c = (id: string, name: string, roas: number, budget: number, status = "active") => ({ id, name, status, roas_target: roas, budget });
const a = (id: string, campaign_id: string, status = "ACTIVE") => ({ item_id: id, title: `Item ${id}`, campaign_id, status });

test("primeira foto só guarda, sem mudanças", () => {
    const e = montarEstado(payload([c("1", "Rent", 10, 50)], [a("A", "1")]));
    const r = proximaFoto(null, "o", "2026-12-04", e);
    assert.equal(r.mudancas, null);
    assert.equal(r.linha.dia_anterior, null);
});

test("ROAS, orçamento, status e campanha nova saem como mudança do gestor", () => {
    const antes = montarEstado(payload([c("1", "Rent", 10, 50), c("2", "Vis", 4, 25)], []));
    const depois = montarEstado(payload([c("1", "Rent", 12, 60), c("2", "Vis", 4, 25, "paused"), c("3", "Nova", 5, 35)], []));
    const m = diferencas(antes, depois);
    assert.deepEqual(m.map(x => x.tipo).sort(), ["campanha_criada", "campanha_orcamento", "campanha_roas", "campanha_status"]);
    assert.ok(m.every(x => x.origem === "gestor"));
});

test("anúncio que troca, sai ou entra em campanha é do gestor; estoque é do sistema; fora de campanha é ignorado", () => {
    const camps = [c("1", "Vis", 4, 25), c("2", "Incubadora", 20, 10)];
    const antes = montarEstado(payload(camps, [a("A", "1"), a("B", "1"), a("C", ""), a("D", "2"), a("E", "", "HOLD"), a("F", "1")]));
    const depois = montarEstado(payload(camps, [a("A", "2"), a("B", ""), a("C", "1"), a("D", "2", "EMPTY"), a("E", "", "EMPTY"), a("F", "1", "PAUSED")]));
    const m = Object.fromEntries(diferencas(antes, depois).map(x => [x.entidade_id, x]));
    assert.equal(m.A.tipo, "anuncio_trocou"); assert.equal(m.A.antes, "Vis"); assert.equal(m.A.depois, "Incubadora");
    assert.equal(m.B.tipo, "anuncio_saiu");
    assert.equal(m.C.tipo, "anuncio_entrou");
    assert.equal(m.D.origem, "sistema"); assert.equal(m.D.depois, "sem anúncio ativo (EMPTY)");
    assert.equal(m.E, undefined);
    assert.equal(m.F.origem, "gestor"); assert.equal(m.F.depois, "pausado no Ads");
});

test("dia novo empurra a foto; rodada repetida no mesmo dia compara com a mesma anterior", () => {
    const e1 = montarEstado(payload([c("1", "Rent", 10, 50)], []));
    const e2 = montarEstado(payload([c("1", "Rent", 12, 50)], []));
    const e3 = montarEstado(payload([c("1", "Rent", 15, 50)], []));
    const d1 = proximaFoto(null, "o", "2026-12-04", e1).linha;
    const r2 = proximaFoto(d1, "o", "2026-12-05", e2);
    assert.equal(r2.linha.dia_anterior, "2026-12-04");
    assert.equal(r2.mudancas!.length, 1);
    const r3 = proximaFoto(r2.linha, "o", "2026-12-05", e3);
    assert.equal(r3.linha.dia_anterior, "2026-12-04");
    assert.equal(r3.mudancas![0].antes, "10x"); assert.equal(r3.mudancas![0].depois, "15x");
});
