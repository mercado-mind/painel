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
    evidencia: [{ janela: "7d", metrica: "cliques", valor: 173 }, { janela: "7d", metrica: "unidades", valor: 0 }],
    tendencia: "caindo", confianca: "Seguro", alternativa_descartada: "pausar", muda_se: "venda", executar: false, ...x,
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

test("estratégico: gasto acima de 110% da meta é contenção", () => {
    const e = estrategia(fatos());
    assert.equal(e.postura, "contencao");
    assert.ok(e.restricoes[0].includes("nenhuma decisão pode aumentar verba"));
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
    assert.match(validar([base({ evidencia: [{ janela: "7d", metrica: "cliques", valor: 999 }, { janela: "7d", metrica: "unidades", valor: 0 }] })], f).rejeitadas[0].motivos.join(), /citou 999/);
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
    const d = base({ alvo_id: "CAMP-2", acao: "ajustar_orcamento", orcamento_proposto: 90, roas_objetivo_proposto: undefined, evidencia: [{ janela: "7d", metrica: "roas", valor: 10.17 }, { janela: "7d", metrica: "custo", valor: 271.77 }] });
    assert.equal(validar([d], f).passou, true);
    assert.match(validar([d], f, est).rejeitadas[0].motivos.join(), /contenção/);
});

test("validador: Seguro com 1 evidência, duplicata e dados insuficientes sem lista", () => {
    const f = fatos();
    assert.equal(validar([base({ evidencia: [{ janela: "7d", metrica: "cliques", valor: 173 }] })], f).passou, false);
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
