import assert from "node:assert/strict";
import test from "node:test";
import { REGUA_PADRAO } from "../src/services/publicidade/config";
import { acaoDaMudanca, compararLinhas, estrategia, extrairDecisoes, metricas, montarFatos, montarSistema, validar, type Decisao, type Fatos } from "../src/services/publicidade/agente";

const m = (cost: number, revenue: number, clicks: number, units: number) => ({ cost, revenue, clicks, units, impressions: 0 });
const comp = {
    campanhas: [
        { id: "1", name: "Visibilidade", status: "active", roas_target: 4.5, budget: 30, j: { "30d": m(415.44, 972.15, 431, 9), "7d": m(117.71, 0, 173, 0) } },
        { id: "2", name: "Rentabilidade", status: "active", roas_target: 13, budget: 70, j: { "30d": m(936.77, 10961.2, 1424, 221), "7d": m(271.77, 2762.6, 343, 53) } },
        { id: "3", name: "Antiga", status: "paused", roas_target: 6, budget: 10, j: { "30d": m(0, 0, 0, 0) } },
    ],
    anuncios: [
        { item_id: "MLB1", mlb_id: "MLB1", title: "Cera", status: "ACTIVE", campaign_id: "2", campaign_name: "Rentabilidade", j: { "30d": m(67.58, 427.2, 67, 2), "7d": m(26.04, 0, 27, 0) } },
        { item_id: "MLB2", mlb_id: "MLB2", title: "Sem sinal", status: "ACTIVE", campaign_id: "2", campaign_name: "Rentabilidade", j: { "30d": m(10, 200, 20, 5) } },
    ],
};
const classificacao: any = {
    conta: [], campanhas: [{ id: "1", nome: "Visibilidade", etapa: "visibilidade", sinais: [{ id: "S5", rotulo: "Piorando", detalhe: "x", tom: "bad" }] }],
    anuncios: [{ chave: "MLB1", titulo: "Cera", campanha: "Rentabilidade", etapa: "rentabilidade", preco: 50, estoque: 10, inicio: false, sinais: [{ id: "S2", rotulo: "Cliques sem venda", detalhe: "27", tom: "bad" }] }],
    cobertura: { anunciosComGasto: 2, comPreco: 1 },
};
const fatos = (): Fatos => montarFatos({ conta: "João", ownerId: "o1", dia: "2026-12-04", regua: REGUA_PADRAO, comp, classificacao, metas: { faturamento: 40000, investimento: 1000, roas: 10, tacos: 5 }, tarefas: [] });
const base = (x: Partial<Decisao> = {}): Decisao => ({
    alvo_id: "CAMP-1", acao: "subir_roas_objetivo", regra: "S2", roas_objetivo_proposto: 5,
    situacao: "Visibilidade com ROAS obj. 4,5", sugestao: "Subir o ROAS obj. para 5", porque: ["173 cliques sem venda em 7 dias", "ROAS 30d de 2,34 já abaixo da faixa"],
    evidencia: [{ janela: "7d", metrica: "cliques", valor: 173 }, { janela: "30d", metrica: "roas", valor: 2.34 }],
    tendencia: "caindo", confianca: "Seguro", alternativa_descartada: "pausar", muda_se: "venda", executar: false,
    fatores: [{ fonte: "ads", leitura: "173 cliques sem venda em 7 dias", peso: "a_favor" }, { fonte: "meta", leitura: "conta dentro do plano", peso: "neutro" }, { fonte: "item", leitura: "item sem venda fora do Ads", peso: "a_favor" }], ...x,
});

test("métricas derivadas por janela", () => {
    const x = metricas(m(100, 1000, 50, 5))!;
    assert.equal(x.roas, 10); assert.equal(x.acos, 10); assert.equal(x.cpc, 2); assert.equal(x.conversao, 10); assert.equal(x.ticket_medio, 200);
});

test("fatos: campanhas ativas ou com gasto e só anúncios com sinal", () => {
    const f = fatos();
    assert.deepEqual(Object.keys(f.alvos).sort(), ["CAMP-1", "CAMP-2", "MLB1"]);
    assert.equal(f.alvos["MLB1"].preco, 50);
    assert.equal(f.totais["30d"]!.custo, 1352.21);
    assert.equal(f.fase, "simulacao");
});

test("estratégico: gasto acima de 110% da meta com resultado ruim é contenção; com resultado bom, acima do ritmo (sem corte)", () => {
    const e = estrategia(fatos());
    assert.equal(e.postura, "contencao");
    assert.ok(e.restricoes[0].includes("Nenhuma decisão aumenta verba"));
    assert.ok(e.restricoes[0].includes("no máximo 30% por ciclo"));
    const f = fatos(); const meta = f.metas!.roas || f.regua.roasConta;
    f.totais["7d"] = metricas(m(100, 100 * (meta + 2), 100, 10)); f.totais["30d"] = metricas(m(f.totais["30d"]!.custo, f.totais["30d"]!.custo * (meta + 2), 400, 40));
    const b = estrategia(f);
    assert.equal(b.postura, "acima_do_ritmo");
    assert.ok(b.prioridades[0].includes("NÃO cortar orçamento"));
    assert.ok(b.conversaCliente && b.conversaCliente.includes("Perguntar ao cliente"));
});

test("estratégico: espaço de verba com ROAS na meta é crescer; sem meta é sem_meta", () => {
    const f = fatos(); f.metas = { faturamento: null, investimento: 10000, roas: 5, tacos: null };
    f.totais["7d"] = metricas(m(100, 1000, 100, 10)); f.totais["30d"] = metricas(m(500, 4000, 400, 40));
    assert.equal(estrategia(f).postura, "crescer");
    f.metas = null;
    assert.equal(estrategia(f).postura, "sem_meta");
});

test("validador aprova decisão correta", () => {
    const v = validar([base()], fatos());
    assert.equal(v.passou, true, JSON.stringify(v.rejeitadas));
});

test("validador barra número inventado, métrica inexistente e execução na simulação", () => {
    const f = fatos();
    assert.match(validar([base({ evidencia: [{ janela: "7d", metrica: "cliques", valor: 999 }, { janela: "30d", metrica: "roas", valor: 2.34 }] })], f).rejeitadas[0].motivos.join(), /citou 999/);
    assert.equal(validar([base({ evidencia: [{ janela: "15d", metrica: "cliques", valor: 1 }, { janela: "7d", metrica: "unidades", valor: 0 }] })], f).passou, false);
    assert.equal(validar([base({ executar: true })], f).passou, false);
});

test("validador: ROAS de visibilidade acima de 5 é barrado", () => {
    assert.equal(validar([base({ roas_objetivo_proposto: 6 })], fatos()).passou, false);
});

test("validador: pausar sem correção anterior e desligar visibilidade sem instrução são barrados", () => {
    const f = fatos();
    assert.equal(validar([base({ acao: "pausar", checagens_pausa: { conversao_natural: true, cpc: true, acos: true } })], f).passou, false);
    assert.equal(validar([base({ acao: "desligar_visibilidade" })], f).passou, false);
});

test("validador: contenção barra aumento de orçamento", () => {
    const f = fatos(), est = estrategia(f);
    const d = base({ alvo_id: "CAMP-2", acao: "ajustar_orcamento", orcamento_proposto: 90, projecao: "R$ 90 × 30 × ROAS 7d 10,17 = R$ 27.459", roas_objetivo_proposto: undefined, evidencia: [{ janela: "7d", metrica: "roas", valor: 10.17 }, { janela: "30d", metrica: "custo", valor: 936.77 }] });
    assert.equal(validar([d], f).passou, true);
    assert.match(validar([d], f, est).rejeitadas[0].motivos.join(), /contenção/);
    // Sem a projeção, barra.
    assert.match(validar([{ ...d, projecao: "" }], f).rejeitadas[0].motivos.join(), /projecao/);
});

test("validador: Seguro com 1 evidência, duplicata e dados insuficientes sem lista", () => {
    const f = fatos();
    assert.equal(validar([base({ evidencia: [{ janela: "7d", metrica: "cliques", valor: 173 }] })], f).passou, false);
    assert.equal(validar([base({ acao: "dados_insuficientes", evidencia: [], confianca: "Suposição", falta: ["preço"] })], f).passou, true);
    assert.equal(validar([base(), base()], f).rejeitadas.length, 1);
    assert.equal(validar([base({ acao: "dados_insuficientes", evidencia: [], confianca: "Suposição" })], f).passou, false);
});

test("extrai o JSON de decisões com ou sem cerca", () => {
    assert.equal(extrairDecisoes('```json\n{"decisoes":[{"alvo_id":"x"}]}\n```')!.length, 1);
    assert.equal(extrairDecisoes("sem json"), null);
});

test("instruções usam os textos da aba Agente e a régua", () => {
    const s = montarSistema({ "gerais-papel": ["Papel X"], "gerais-inviolaveis": ["Regra Y"] }, REGUA_PADRAO);
    assert.ok(s.includes("Papel X") && s.includes("Regra Y") && s.includes("visibilidade 3 a 5"));
});

test("mudança da foto vira ação do gestor", () => {
    assert.equal(acaoDaMudanca({ tipo: "campanha_roas", entidade: "campanha", entidade_id: "1", nome: "", antes: "4,5x", depois: "5x" }), "subir_roas_objetivo");
    assert.equal(acaoDaMudanca({ tipo: "campanha_roas", entidade: "campanha", entidade_id: "1", nome: "", antes: "13x", depois: "11x" }), "descer_roas_objetivo");
    assert.equal(acaoDaMudanca({ tipo: "anuncio_trocou", entidade: "anuncio", entidade_id: "a", nome: "", antes: "A", depois: "B" }), "mover_campanha");
    assert.equal(acaoDaMudanca({ tipo: "campanha_status", entidade: "campanha", entidade_id: "1", nome: "", antes: "Ativa", depois: "Pausada" }), "pausar");
});

test("comparação nos quatro lados, e aguardando sem foto seguinte", () => {
    const decs = [{ alvo_id: "CAMP-1", acao: "subir_roas_objetivo" }, { alvo_id: "CAMP-2", acao: "ajustar_orcamento" }, { alvo_id: "MLB1", acao: "abrir_tarefa_conversao" }, { alvo_id: "CAMP-9", acao: "subir_roas_objetivo" }];
    const ms = [
        { tipo: "campanha_roas", entidade: "campanha", entidade_id: "1", nome: "Vis", antes: "4,5x", depois: "5x" },
        { tipo: "campanha_roas", entidade: "campanha", entidade_id: "2", nome: "Rent", antes: "13x", depois: "11x" },
        { tipo: "campanha_status", entidade: "campanha", entidade_id: "7", nome: "Black", antes: "Ativa", depois: "Pausada" },
    ];
    const lado = Object.fromEntries(compararLinhas(decs, ms).map(l => [l.alvo_id, l.lado]));
    assert.deepEqual(lado, { "CAMP-1": "os_dois", "CAMP-2": "diferente", MLB1: "os_dois", "CAMP-9": "so_agente", "CAMP-7": "so_gestor" });
    assert.ok(compararLinhas(decs, null).every(l => l.lado === "aguardando"));
});

import { normalizarMensagens, relatorioDoGestor } from "../src/services/publicidade/whatsappGestor";

test("WhatsApp: separa o relatório do gestor das mensagens do cliente", () => {
    const agora = Date.now() / 1000;
    const raw = { messages: { records: [
        { pushName: "Luan Carvalho", messageTimestamp: agora - 3600, message: { conversation: "Relatório semanal: ".padEnd(200, "x") } },
        { pushName: "Luan Carvalho", messageTimestamp: agora - 3000, message: { conversation: "bom dia" } },
        { pushName: "Cliente", messageTimestamp: agora - 2000, message: { extendedTextMessage: { text: "Quero gastar no máximo 1000 no mês" } } },
        { pushName: "Cliente", messageTimestamp: agora - 40 * 86400, message: { conversation: "antiga" } },
    ] } };
    const msgs = normalizarMensagens(raw, ["Luan"], Date.now() - 14 * 86400_000);
    assert.equal(msgs.length, 3);
    assert.equal(relatorioDoGestor(msgs).length, 1);
    assert.equal(msgs.filter(m => !m.doGestor)[0].texto, "Quero gastar no máximo 1000 no mês");
});

import { contextoDosItens, curvaABC } from "../src/services/publicidade/agente";

test("nunca decidir no primeiro dado: mudança com 1 fator ou 1 janela é barrada", () => {
    const f = fatos();
    assert.match(validar([base({ porque: ["só o CPC"] })], f).rejeitadas[0].motivos.join(), /2 fatores/);
    assert.match(validar([base({ evidencia: [{ janela: "7d", metrica: "cliques", valor: 173 }, { janela: "7d", metrica: "unidades", valor: 0 }] })], f).rejeitadas[0].motivos.join(), /mais de uma janela/);
    assert.match(validar([base({ situacao: "" })], f).rejeitadas[0].motivos.join(), /situação/);
});

test("curva ABC 80/15/5 e contexto do item com curva anterior e tendência", () => {
    const c = curvaABC(new Map([["a", 800], ["b", 150], ["c", 50]]));
    assert.deepEqual([c.get("a"), c.get("b"), c.get("c")], ["A", "B", "C"]);
    const v: any[] = [];
    for (let i = 0; i < 30; i++) { const dia = new Date(Date.UTC(2026, 11, 3 - i)).toISOString().slice(0, 10); v.push({ item_id: "MLB1", title: "Massa", metric_date: dia, revenue: 100, units: 1 }, { item_id: "MLB2", title: "Cera", metric_date: dia, revenue: 10, units: 1 }); }
    for (let i = 30; i < 60; i++) { const dia = new Date(Date.UTC(2026, 11, 3 - i)).toISOString().slice(0, 10); v.push({ item_id: "MLB2", title: "Cera", metric_date: dia, revenue: 100, units: 1 }, { item_id: "MLB1", title: "Massa", metric_date: dia, revenue: 5, units: 1 }); }
    const ctx = contextoDosItens(v, "2026-12-03");
    const m1 = ctx.porId.get("MLB1")!;
    assert.equal(m1.curva, "A"); assert.equal(m1.curva_anterior, "C"); assert.equal(m1.unidades_30d, 30); assert.equal(m1.unidades_7d, 7);
    assert.equal(ctx.porTitulo.get("cera")!.curva, "B");
});

test("mover de campanha exige olhar o item quando há dado do item", () => {
    const f = fatos();
    f.alvos["MLB1"].item = { curva: "A", curva_anterior: "B", unidades_30d: 40, receita_30d: 4000, unidades_7d: 12, receita_7d: 1200, unidades_30d_anterior: 20, receita_30d_anterior: 2000, participacao_ads_pct: 10, tendencia_vendas: "subindo" };
    const mover = base({ alvo_id: "MLB1", acao: "mover_campanha", etapa_destino: "rentabilidade", roas_objetivo_proposto: 12, proximo_passo: "manter se o ROAS segurar", evidencia: [{ janela: "7d", metrica: "cliques", valor: 27 }, { janela: "30d", metrica: "roas", valor: 6.32 }] });
    assert.match(validar([mover], f).rejeitadas[0].motivos.join(), /olhar o item/);
    const ok = { ...mover, evidencia: [...mover.evidencia, { janela: "item", metrica: "unidades_30d", valor: 40 }] };
    assert.equal(validar([ok], f).passou, true, JSON.stringify(validar([ok], f).rejeitadas));
    // Sem o próximo passo, barra.
    assert.match(validar([{ ...ok, proximo_passo: "" }], f).rejeitadas[0].motivos.join(), /proximo_passo/);
});

test("mover de campanha: sobe uma etapa por ciclo (visibilidade não vai direto para rentabilidade)", () => {
    const f = fatos();
    f.alvos["MLB1"].etapa = "visibilidade";
    f.alvos["MLB1"].item = { curva: "A", curva_anterior: "B", unidades_30d: 40, receita_30d: 4000, unidades_7d: 12, receita_7d: 1200, unidades_30d_anterior: 20, receita_30d_anterior: 2000, participacao_ads_pct: 10, tendencia_vendas: "subindo" };
    const ev = [{ janela: "7d", metrica: "cliques", valor: 27 }, { janela: "30d", metrica: "roas", valor: 6.32 }, { janela: "item", metrica: "unidades_30d", valor: 40 }];
    const salto = base({ alvo_id: "MLB1", acao: "mover_campanha", etapa_destino: "rentabilidade", roas_objetivo_proposto: 12, proximo_passo: "x", evidencia: ev });
    assert.match(validar([salto], f).rejeitadas[0].motivos.join(), /salto de etapa/);
    const passo = { ...salto, etapa_destino: "crescimento", roas_objetivo_proposto: f.regua.cresRoasMin };
    assert.doesNotMatch(JSON.stringify(validar([passo], f).rejeitadas), /salto de etapa/);
});

test("validador: na contenção, remanejar (cortar de um lado e somar do outro) é permitido", () => {
    const f = fatos(), est = estrategia(f);
    const ids = Object.keys(f.alvos).filter(k => k.startsWith("CAMP-") && f.alvos[k].orcamento_diario != null);
    if (ids.length < 2) return;
    const [a, b] = ids, oa = f.alvos[a].orcamento_diario!, ob = f.alvos[b].orcamento_diario!;
    const ev = [{ janela: "7d", metrica: "custo", valor: f.alvos[a].janelas["7d"]?.custo ?? 0 }, { janela: "30d", metrica: "custo", valor: f.alvos[a].janelas["30d"]?.custo ?? 0 }];
    const corte = base({ alvo_id: a, acao: "ajustar_orcamento", orcamento_proposto: oa - 10, projecao: "x", roas_objetivo_proposto: undefined, evidencia: ev, confianca: "Provável" });
    const soma = base({ alvo_id: b, acao: "ajustar_orcamento", orcamento_proposto: ob + 10, projecao: "x", roas_objetivo_proposto: undefined, evidencia: ev, confianca: "Provável" });
    const so = validar([soma], f, est).rejeitadas.flatMap(r => r.motivos).join(" ");
    assert.match(so, /contenção/);
    const juntos = validar([corte, soma], f, est).rejeitadas.flatMap(r => r.motivos).join(" ");
    assert.doesNotMatch(juntos, /contenção/);
});

test("forma curta: manter sem redação passa; mudança continua exigindo tudo", () => {
    const curta = { alvo_id: "CAMP-1", acao: "manter", regra: "S1", evidencia: [{ janela: "7d", metrica: "cliques", valor: 173 }], confianca: "Provável", porque: ["173 cliques em 7d, ainda dentro do esperado"], executar: false } as any;
    assert.equal(validar([curta], fatos()).passou, true);
    assert.equal(validar([{ ...curta, porque: [] }], fatos()).passou, false);
    const semRedacao = { ...curta, acao: "subir_roas_objetivo", roas_objetivo_proposto: 5 };
    const v = validar([semRedacao], fatos());
    assert.equal(v.passou, false);
    assert.match(v.rejeitadas[0].motivos.join(" "), /campos obrigatórios ausentes/);
    assert.equal(validar([base()], fatos()).passou, true);
});
