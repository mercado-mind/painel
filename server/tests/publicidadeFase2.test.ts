import { test } from "node:test";
import assert from "node:assert/strict";
import { validarFicha, fichaValida, extrairFicha } from "../src/services/publicidade/estrategico";
import { validarRelatorio, semanaDe, extrairRelatorio, type InsumosRelatorio } from "../src/services/publicidade/relatorio";
import { planoDeExecucao, campanhaDaEtapa } from "../src/services/publicidade/execucao";
import { montarPedido, type Fatos, type Decisao } from "../src/services/publicidade/agente";
import { REGUA_PADRAO } from "../src/services/publicidade/config";

/* Estratégico */
test("ficha: pedido sem mensagem do cliente (ou do gestor) sai; listas são cortadas", () => {
    const msgs = [{ id: "WA-1", autor: "Cliente", texto: "não mexer no chapéu", data: "2026-12-01", doGestor: false }, { id: "WA-2", autor: "Luan", texto: "relatório", data: "2026-12-01", doGestor: true }];
    const f = extrairFicha(JSON.stringify({ ficha: { resumo: "r", objetivo: "o", pedidos_do_cliente: [{ id: "WA-1", pedido: "não mexer no chapéu", data: "01/12" }, { id: "WA-2", pedido: "x", data: "" }, { id: "WA-9", pedido: "y", data: "" }], nao_mexer: ["Chapéu"], produtos_foco: Array(10).fill("p"), fora_do_ads: [], riscos: [], perguntas_em_aberto: [] } }))!;
    const v = validarFicha(f, msgs);
    assert.deepEqual(v.ficha.pedidos_do_cliente.map(p => p.id), ["WA-1"]);
    assert.equal(v.removidos.length, 2);
    assert.equal(v.ficha.produtos_foco.length, 6);
    assert.equal(fichaValida(new Date(Date.now() - 3 * 86400_000).toISOString(), new Date()), true);
    assert.equal(fichaValida(new Date(Date.now() - 8 * 86400_000).toISOString(), new Date()), false);
});

/* Relatório */
const ins: InsumosRelatorio = {
    conta: "Usedez", semana: semanaDe({ "7d": { custo: 242.83, receita: 4447.44, roas: 18.32, unidades: 116 }, "30d": { custo: 1057.7, receita: 19957.75, roas: 18.87, unidades: 519 } }, "2026-12-05"),
    metas: { investimento: 1500, roas: 10 }, postura: "crescer", mudancas: [], tarefas: [], pedidos_do_cliente: [], fora_do_ads: [],
};
test("relatório: números citados precisam existir; não diz que já executou", () => {
    assert.deepEqual(validarRelatorio({ mensagem: "Investimento de *R$ 242,83* e ROAS 18,3 na semana. Recomendamos subir o orçamento.", destaques: [], depende_do_cliente: [] }, ins), []);
    const e = validarRelatorio({ mensagem: "Investimos R$ 999,00 com ROAS 25. Ajustamos as campanhas.", destaques: [], depende_do_cliente: [] }, ins);
    assert.equal(e.length, 3);
    assert.equal(ins.semana.media_semanal_30d.investimento, 246.8);
    assert.equal(extrairRelatorio("sem json"), null);
});

/* Execução */
const fatos = (): Fatos => ({
    conta: "X", owner_id: "o", dia: "2026-12-05", fase: "simulacao", regua: REGUA_PADRAO, totais: {}, metas: null, instrucoes_externas: [], tarefas_recentes: [],
    alvos: {
        "CAMP-10": { tipo: "campanha", nome: "Visibilidade", etapa: "visibilidade", status: "active", roas_objetivo: 3, orcamento_diario: 35, sinais: [], janelas: { "30d": { custo: 600 } as any }, historico_correcoes: [] },
        "CAMP-20": { tipo: "campanha", nome: "Crescimento", etapa: "crescimento", status: "active", roas_objetivo: 8, orcamento_diario: 30, sinais: [], janelas: { "30d": { custo: 300 } as any }, historico_correcoes: [] },
        "MLB1": { tipo: "anuncio", nome: "Chapéu", etapa: "visibilidade", status: "active", ad_group_id: "555", campanha_atual: { id: "10", nome: "Visibilidade", etapa: "visibilidade", roas_objetivo: 3 }, sinais: [], janelas: {}, historico_correcoes: [] },
    },
});
const dec = (x: Partial<Decisao>): Decisao => ({ alvo_id: "CAMP-10", acao: "manter", regra: "S1", evidencia: [], tendencia: "", confianca: "Provável", alternativa_descartada: "", muda_se: "", executar: false, ...x });

test("plano: subir ROAS gera PUT na campanha com o desfazer", () => {
    const p = planoDeExecucao(dec({ acao: "subir_roas_objetivo", roas_objetivo_proposto: 3.5 }), fatos());
    assert.equal(p.tipo, "ads");
    assert.deepEqual(p.chamadas[0].corpo, { roas_target: 3.5 });
    assert.deepEqual(p.desfazer[0].corpo, { roas_target: 3 });
    assert.equal(planoDeExecucao(dec({ acao: "subir_roas_objetivo", roas_objetivo_proposto: 40 }), fatos()).tipo, "bloqueado");
});

test("plano: mover anúncio usa o grupo e a campanha ativa da etapa de destino", () => {
    const f = fatos();
    assert.equal(campanhaDaEtapa(f, "crescimento")?.id, "20");
    const p = planoDeExecucao(dec({ alvo_id: "MLB1", acao: "mover_campanha", etapa_destino: "crescimento", roas_objetivo_proposto: 8 }), f);
    assert.deepEqual(p.chamadas[0].corpo, { ad_groups: [555], status: "active", campaign_id: 20 });
    assert.deepEqual(p.desfazer[0].corpo, { ad_groups: [555], status: "active", campaign_id: 10 });
    const sem = planoDeExecucao(dec({ alvo_id: "MLB1", acao: "mover_campanha", etapa_destino: "rentabilidade" }), f);
    assert.equal(sem.chamadas[0].metodo, "POST");
    assert.match(sem.gate.join(" "), /aprovação humana/);
});

test("plano: aumento de orçamento acima de 30% pede aprovação humana; tarefa não mexe no Ads", () => {
    assert.match(planoDeExecucao(dec({ acao: "ajustar_orcamento", orcamento_proposto: 60 }), fatos()).gate.join(" "), /acima de 30%/);
    assert.equal(planoDeExecucao(dec({ alvo_id: "MLB1", acao: "abrir_tarefa_conversao" }), fatos()).tipo, "tarefa");
});

test("reestruturação leva os passos e padrões da aba Configuração no pedido", () => {
    const f = fatos(); f.frente = "reestruturacao";
    const p = montarPedido(f, { postura: "sem_meta", gasto30: 0, metaInvestimento: null, pctMeta: null, roas30: null, roas7: null, restricoes: [], prioridades: [] }, undefined, { "ree-decide": ["passo A"], "ree-padroes": ["P-R07 rotular"] });
    assert.match(p, /REESTRUTURAÇÃO/);
    assert.match(p, /passo A/);
    assert.match(p, /P-R07/);
});

import { extrairDecisoes } from "../src/services/publicidade/agente";
test("resposta cortada pelo limite: aproveita as decisões completas", () => {
    const ds = extrairDecisoes('{"decisoes": [{"alvo_id":"A","acao":"manter","porque":["x \\"y\\" {z}"]},{"alvo_id":"B","acao":"pausar"},{"alvo_id":"C","acao":"mov');
    assert.deepEqual(ds?.map(d => d.alvo_id), ["A", "B"]);
    assert.equal(extrairDecisoes("sem json nenhum"), null);
});

import { PEDIDOS } from "../src/services/publicidade/filaPublicidade";
test("fila: os pedidos do painel ficam fora do despachante de eventos", () => {
    assert.deepEqual(PEDIDOS, ["publicidade.rodar.solicitado", "publicidade.aprendiz.solicitado", "publicidade.grupos.solicitado", "publicidade.fichas.solicitado", "publicidade.aviso.solicitado", "publicidade.instancias.solicitado"]);
    // O despachante de eventos exclui todos eles.
    const fonte = require("node:fs").readFileSync(require("node:path").join(__dirname, "../src/services/publicidade/orquestracao.ts"), "utf8");
    for (const p of PEDIDOS) assert.ok(fonte.includes(p), p);
});

import { somarContextos } from "../src/services/publicidade/agente";
test("item com variações: soma as vendas de todas e fica com a melhor curva", () => {
    const base = { participacao_ads_pct: null, tendencia_vendas: "estável" as const };
    const r = somarContextos([
        { ...base, curva: "B", curva_anterior: "A", unidades_30d: 4, receita_30d: 1464, unidades_7d: 1, receita_7d: 366, unidades_30d_anterior: 6, receita_30d_anterior: 2196 },
        { ...base, curva: "C", curva_anterior: null, unidades_30d: 2, receita_30d: 732, unidades_7d: 0, receita_7d: 0, unidades_30d_anterior: 0, receita_30d_anterior: 0 },
    ])!;
    assert.equal(r.unidades_30d, 6);
    assert.equal(r.curva, "B");
    assert.equal(r.curva_anterior, "A");
    assert.equal(r.variacoes, 2);
});

test("relatório: número citado dentro do texto de uma decisão passa no validador", async () => {
    const { validarRelatorio } = await import("../src/services/publicidade/relatorio");
    const insumos: any = { semana: { investimento_7d: 100 }, mudancas: [{ alvo: "Filme Pvc", sugestao: "mover", porque: "ROAS 7d de 20,9 contra objetivo 7" }] };
    assert.deepEqual(validarRelatorio({ mensagem: "Filme Pvc (ROAS 20,9 na semana)" } as any, insumos), []);
    assert.equal(validarRelatorio({ mensagem: "Filme Pvc (ROAS 33,4 na semana)" } as any, insumos).length, 1);
});

test("recorrência: dias seguidos vendendo, dias com venda e soma de variações", async () => {
    const { recorrencia, somarContextos } = await import("../src/services/publicidade/agente");
    const r = recorrencia([0, 0, 0, 0, 0, 2, 0, 1, 1, 1, 2, 1, 1, 3]);
    assert.equal(r.dias_seguidos_vendendo, 7);
    assert.equal(r.dias_com_venda_7d, 7);
    assert.equal(r.dias_com_venda_14d, 8);
    const espigada = recorrencia([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 9, 0, 0]);
    assert.equal(espigada.dias_seguidos_vendendo, 0);
    assert.equal(espigada.dias_com_venda_7d, 1);
    const base: any = { curva: "B", curva_anterior: "C", unidades_30d: 3, receita_30d: 10, unidades_7d: 2, receita_7d: 5, unidades_30d_anterior: 0, receita_30d_anterior: 0, participacao_ads_pct: null, tendencia_vendas: "subindo" };
    const s = somarContextos([{ ...base, ...recorrencia([0, 0, 0, 0, 0, 0, 0, 1, 0, 1, 0, 1, 0, 1]) }, { ...base, ...recorrencia([0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 1, 0, 1, 0]) }])!;
    assert.equal(s.dias_seguidos_vendendo, 7);
});

test("ritmo do mês: projeta o gasto com os dias que faltam e estima os dias sem registro", async () => {
    const { ritmoDoMes } = await import("../src/services/publicidade/agente");
    // Meta de R$ 4.000; dia 15 de um mês de 30 dias; 14 dias registrados somando R$ 2.800; ritmo de 7 dias R$ 1.400 (R$ 200/dia).
    const g = Array.from({ length: 14 }, (_, i) => ({ dia: `2026-11-${String(i + 1).padStart(2, "0")}`, custo: 200 }));
    const r = ritmoDoMes(g, 1400, "2026-11-15", 4000);
    assert.equal(r.dias_passados, 14); assert.equal(r.dias_restantes, 16); assert.equal(r.gasto_mes, 2800);
    assert.equal(r.projecao_mes, 6000); assert.equal(r.pct_projecao, 150);
    // Sem nenhum registro: estima os 4 dias passados pelo ritmo.
    const e = ritmoDoMes([], 700, "2026-12-05", 5000);
    assert.equal(e.dias_estimados, 4); assert.equal(e.gasto_mes, 400); assert.equal(e.projecao_mes, 3100);
});

test("ritmo do mês: leitura exata do Mercado Ads substitui a estimativa", async () => {
    const { ritmoDoMes } = await import("../src/services/publicidade/agente");
    // Hoje 05/12: exato de 01 a 03/12 = R$ 600; livro tem 04/12 = R$ 205; nenhum dia estimado.
    const r = ritmoDoMes([{ dia: "2026-12-04", custo: 205 }], 1400, "2026-12-05", 5000, { ate: "2026-12-03", custo: 600 });
    assert.equal(r.dias_estimados, 0); assert.equal(r.dias_com_dado, 4); assert.equal(r.gasto_mes, 805);
    assert.equal(r.projecao_mes, 805 + 200 * 27);
});

test("leitura da conta (LIVE-0511): concentração, campeões misturados, remanejamento e data sazonal", async () => {
    const { leituraDaConta, proximaDataSazonal, datasSazonais } = await import("../src/services/publicidade/leituraConta");
    const { REGUA_PADRAO } = await import("../src/services/publicidade/config");
    assert.equal(datasSazonais(2026).find(x => x.nome === "Black Friday")!.data, "2026-11-27");
    assert.deepEqual(proximaDataSazonal("2026-12-05"), { nome: "Natal", data: "2026-12-25", dias: 20 });
    const camp = (id: string, name: string, budget: number, cost7: number, rev7: number, roasT: number) => ({ id, name, status: "active", budget, roas_target: roasT, j: { "7d": { cost: cost7, revenue: rev7 } } });
    const ad = (id: string, camp: string, cname: string) => ({ item_id: id, mlb_id: id, title: `Item ${id}`, status: "active", campaign_id: camp, campaign_name: cname, j: {} });
    const part: Record<string, any> = { MLB1: { participacao_faturamento_pct: 50, unidades_30d: 40, dias_com_venda_14d: 14 }, MLB2: { participacao_faturamento_pct: 25, unidades_30d: 20, dias_com_venda_14d: 12 }, MLB3: { participacao_faturamento_pct: 0, unidades_30d: 0, dias_com_venda_14d: 0 } };
    const l = leituraDaConta({
        campanhas: [camp("1", "Rentabilidade", 100, 700, 15960, 15) as any, camp("2", "Crescimento", 50, 300, 1068, 7) as any],
        anuncios: [ad("MLB1", "1", "Rentabilidade") as any, ad("MLB2", "1", "Rentabilidade") as any, ad("MLB3", "1", "Rentabilidade") as any],
        itemDe: (a: any) => part[a.mlb_id] || null, regua: REGUA_PADRAO, metaRoas: 10, hoje: "2026-12-05",
    });
    assert.equal(l.concentracao!.itens_para_70pct, 2); assert.equal(l.concentracao!.risco, true);
    assert.equal(l.campeoes_misturados[0].novos_ou_sem_venda, 1);
    assert.equal(l.remanejamento[0].de, "Crescimento"); assert.equal(l.remanejamento[0].para, "Rentabilidade");
    assert.ok(l.remanejamento[0].faturamento_mes_ganho > l.remanejamento[0].faturamento_mes_perdido);
    assert.equal(l.data_sazonal!.nome, "Natal");
});

test("aviso ao dono: só número privado da lista; grupo e número de fora são recusados", async () => {
    const { destinoValido, destinosPermitidos } = await import("../src/services/publicidade/avisoDono");
    const ok = destinosPermitidos({ PUB_AVISO_NUMEROS: "5519971188365, 12345, 120363431301072935@g.us" } as any);
    assert.deepEqual(ok, ["5519971188365"]);
    assert.equal(destinoValido("5519971188365", ok), true);
    assert.equal(destinoValido("120363431301072935@g.us", ok), false);
    assert.equal(destinoValido("5511999999999", ok), false);
});
