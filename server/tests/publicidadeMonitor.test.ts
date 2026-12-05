import { test } from "node:test";
import assert from "node:assert/strict";
import { alertasDaConta, diaSemanalDaConta } from "../src/services/publicidade/monitor";
import { REGUA_PADRAO } from "../src/services/publicidade/config";
import { montarFatos, validarUma, type Decisao } from "../src/services/publicidade/agente";

const M = (cost: number, clicks: number, units = 0, revenue = 0) => ({ cost, clicks, units, revenue });
const camp = (id: string, budget: number, d1: any, s7: any, status = "active") => ({ id, name: `Camp ${id}`, status, budget, roas_target: 5, j: { d1, "7d": s7 } });
const ad = (id: string, d1: any, s7: any) => ({ item_id: id, mlb_id: id, title: `Anúncio ${id}`, status: "active", campaign_id: "1", j: { d1, "7d": s7 } });

test("estouro de orçamento só acima da margem", () => {
    const a = alertasDaConta({ campanhas: [camp("1", 30, M(40, 50, 2, 200), M(200, 300, 10, 1000)), camp("2", 30, M(35, 50, 2, 200), M(200, 300, 10, 1000))], anuncios: [] }, REGUA_PADRAO);
    assert.deepEqual(a.filter(x => x.tipo === "estouro_orcamento").map(x => x.alvo_id), ["CAMP-1"]);
});

test("cliques sem venda num dia e CPC disparado no anúncio", () => {
    const a = alertasDaConta({ campanhas: [], anuncios: [ad("MLB1", M(30, 55, 0), M(70, 140, 5, 500)), ad("MLB2", M(30, 12, 1, 100), M(70, 140, 5, 500))] }, REGUA_PADRAO);
    assert.equal(a.find(x => x.alvo_id === "MLB1")?.tipo, "cliques_sem_venda");
    assert.equal(a.find(x => x.alvo_id === "MLB2")?.tipo, "cpc_disparado");
});

test("campanha que parou de gastar é alerta leve", () => {
    const a = alertasDaConta({ campanhas: [camp("3", 30, M(0, 0), M(140, 200, 5, 700))], anuncios: [] }, REGUA_PADRAO);
    assert.equal(a[0].tipo, "parou_de_gastar");
    assert.equal(a[0].grave, false);
});

test("dia semanal fica entre segunda e sexta e é estável", () => {
    const d = diaSemanalDaConta("a84bf189-46eb-4440-a0da-2013df06650f");
    assert.ok(d >= 1 && d <= 5);
    assert.equal(diaSemanalDaConta("a84bf189-46eb-4440-a0da-2013df06650f"), d);
});

test("frente diária: sem estouro só alerta ou tarefa; com estouro só contém verba", () => {
    const comp = { campanhas: [camp("1", 30, M(40, 50, 2, 200), M(200, 300, 10, 1000))], anuncios: [] };
    const cls = { anuncios: [], campanhas: [], cobertura: {} } as any;
    const f = montarFatos({ conta: "X", ownerId: "o", dia: "2026-12-05", regua: REGUA_PADRAO, comp, classificacao: cls, metas: null, tarefas: [], foco: new Set(["CAMP-1"]) });
    f.frente = "acompanhamento_diario";
    const base: Decisao = { alvo_id: "CAMP-1", acao: "ajustar_orcamento", regra: "S9", evidencia: [{ janela: "d1", metrica: "custo", valor: 40 }, { janela: "7d", metrica: "custo", valor: 200 }], tendencia: "x", confianca: "Provável", alternativa_descartada: "x", muda_se: "x", executar: false, situacao: "x", sugestao: "x", porque: ["a", "b"], orcamento_proposto: 25, projecao: "R$ 25 × 30 × ROAS 7d", fatores: [{ fonte: "ads", leitura: "gasto de ontem acima do orçamento", peso: "a_favor" }, { fonte: "meta", leitura: "ritmo do mês", peso: "a_favor" }] };
    assert.match(validarUma(base, f).join(" "), /só com estouro/);
    f.alertas = [{ tipo: "estouro_orcamento", grave: true, alvo_id: "CAMP-1", alvo_nome: "Camp 1", detalhe: "", numeros: {} }];
    assert.deepEqual(validarUma(base, f), []);
    assert.match(validarUma({ ...base, orcamento_proposto: 40 }, f).join(" "), /só pode diminuir/);
    assert.match(validarUma({ ...base, acao: "mover_campanha", etapa_destino: "crescimento" }, f).join(" "), /não é permitida/);
});
