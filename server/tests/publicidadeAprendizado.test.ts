import { test } from "node:test";
import assert from "node:assert/strict";
import { avaliarD7, num, placar, seguiu, validarPadroes, secaoPadroes, type CasoAvaliado } from "../src/services/publicidade/aprendizado";
import { montarSistema } from "../src/services/publicidade/agente";
import { REGUA_PADRAO } from "../src/services/publicidade/config";

const m = (roas: number, custo = 100, unidades = 5) => ({ roas, custo, unidades, receita: roas * custo, acos: roas ? 100 / roas : 0, cpc: 1, cliques: 100 });
const base = { dia_decisao: "2026-12-04", dia_medido: "2026-12-11" };

test("num lê números da foto diária no formato brasileiro", () => {
    assert.equal(num("R$ 1.234,56"), 1234.56);
    assert.equal(num("ROAS 4,5"), 4.5);
    assert.equal(num("35"), 35);
    assert.equal(num("—"), null);
});

test("problema sem ação e que continuou ruim: confirmou", () => {
    const r = avaliarD7({ ...base, acao: "subir_roas_objetivo", antes: m(2.4), depois: m(2.5) });
    assert.equal(r.previsao, "confirmou");
    assert.equal(r.seguiu_sugestao, false);
});

test("problema que melhorou sozinho: não confirmou", () => {
    const r = avaliarD7({ ...base, acao: "abrir_tarefa_conversao", antes: m(2), depois: m(3) });
    assert.equal(r.previsao, "nao_confirmou");
    assert.match(r.leitura, /sozinho/);
});

test("seguiram a sugestão de subir ROAS e melhorou: confirmou e mede o efeito", () => {
    const mud = [{ dia: "2026-12-06", tipo: "campanha_roas", antes: "ROAS 3", depois: "ROAS 3,5" }];
    const r = avaliarD7({ ...base, acao: "subir_roas_objetivo", antes: m(2.4), depois: m(3.1), mudancas: mud });
    assert.equal(r.seguiu_sugestao, true);
    assert.equal(r.previsao, "confirmou");
});

test("mudança na direção contrária não conta como seguir a sugestão", () => {
    assert.equal(seguiu("subir_roas_objetivo", [{ dia: "x", tipo: "campanha_roas", antes: "5", depois: "4" }]), false);
    assert.equal(seguiu("ajustar_orcamento", [{ dia: "x", tipo: "campanha_orcamento", antes: "R$ 35,00", depois: "R$ 45,00" }], { orcamento: 45, orcamentoAtual: 35 }), true);
    assert.equal(seguiu("ajustar_orcamento", [{ dia: "x", tipo: "campanha_orcamento", antes: "R$ 35,00", depois: "R$ 25,00" }], { orcamento: 45, orcamentoAtual: 35 }), false);
});

test("oportunidade que se manteve confirma; que caiu não confirma", () => {
    assert.equal(avaliarD7({ ...base, acao: "ajustar_orcamento", antes: m(18, 240, 116), depois: m(17, 250, 110) }).previsao, "confirmou");
    assert.equal(avaliarD7({ ...base, acao: "manter", antes: m(10, 200, 40), depois: m(6, 200, 20) }).previsao, "nao_confirmou");
});

test("sem números ou sem gasto: inconclusivo; observação nunca mede", () => {
    assert.equal(avaliarD7({ ...base, acao: "subir_roas_objetivo", antes: m(2), depois: null }).previsao, "inconclusivo");
    assert.equal(avaliarD7({ ...base, acao: "abrir_tarefa_revisao", antes: m(0, 0, 0), depois: m(0, 0, 0) }).previsao, "inconclusivo");
    assert.equal(avaliarD7({ ...base, acao: "observacao", antes: m(2), depois: m(2) }).previsao, "inconclusivo");
});

test("placar calcula acerto só sobre o que deu para medir", () => {
    const p = placar([{ acao: "manter", previsao: "confirmou" }, { acao: "manter", previsao: "nao_confirmou" }, { acao: "pausar", previsao: "confirmou" }, { acao: "pausar", previsao: "inconclusivo" }]);
    assert.equal(p.medidas, 4);
    assert.equal(p.acerto_pct, 67);
    assert.equal(p.por_acao.manter.acerto_pct, 50);
    assert.equal(p.por_acao.pausar.acerto_pct, 100);
});

const caso = (id: string, comentario: string | null, avaliacao: CasoAvaliado["avaliacao"] = "discordo"): CasoAvaliado =>
    ({ id, dia: "2026-12-04", conta: "Usedez", alvo: "Chapéu", acao: "mover_campanha", regra: "S1", situacao: null, sugestao: null, porque: [], avaliacao, comentario, d7: null });

test("Aprendiz: padrão precisa citar caso real; 1 caso só exige comentário explícito e cai para Provável", () => {
    const casos = [caso("c1", "Curva A vinda da Black vai para crescimento primeiro, nunca direto para rentabilidade."), caso("c2", null), caso("c3", null)];
    const ps = [
        { id: "AP-001", titulo: "Curva A da Black vai para crescimento", gatilho: "anúncio curva A em campanha Black", acao: "mover para crescimento", por_que: "dono", casos: ["c1"], confianca: "Seguro" },
        { id: "AP-002", titulo: "Inventado", gatilho: "x", acao: "y", por_que: "z", casos: ["c9"], confianca: "Provável" },
        { id: "AP-003", titulo: "Discordância sem comentário", gatilho: "x", acao: "y", por_que: "z", casos: ["c2"], confianca: "Provável" },
        { id: "AP-004", titulo: "Repetido 2x", gatilho: "x", acao: "y", por_que: "z", casos: ["c2", "c3"], confianca: "Provável" },
        { id: "X-1", titulo: "Id errado", gatilho: "x", acao: "y", por_que: "z", casos: ["c2", "c3"], confianca: "Provável" },
    ];
    const v = validarPadroes(ps, casos, []);
    assert.deepEqual(v.aprovados.map(p => p.id), ["AP-001", "AP-004"]);
    assert.equal(v.aprovados[0].confianca, "Provável");
    assert.equal(v.rejeitados.length, 3);
});

test("Aprendiz: não repete título de padrão existente", () => {
    const v = validarPadroes([{ id: "AP-005", titulo: "Curva A da Black vai para crescimento", gatilho: "x", acao: "y", por_que: "z", casos: ["c2", "c3"], confianca: "Provável" }],
        [caso("c2", null), caso("c3", null)], [{ id: "AP-001", titulo: "Curva A da Black vai para crescimento", status: "aprovado" }]);
    assert.equal(v.aprovados.length, 0);
});

test("padrões aprovados entram nas instruções do decisor", () => {
    const sec = secaoPadroes([{ id: "AP-001", titulo: "Curva A da Black vai para crescimento", gatilho: "anúncio curva A na Black", acao: "mover para crescimento" }]);
    const sis = montarSistema({}, REGUA_PADRAO as any, sec);
    assert.match(sis, /Padrões aprendidos/);
    assert.match(sis, /AP-001/);
    assert.equal(secaoPadroes([]), "");
});

import { historicoDasDecisoes, instrucoesDoGrupo } from "../src/services/publicidade/agente";

test("mensagens do cliente viram instruções com id estável; do gestor e curtas ficam de fora", () => {
    const ins = instrucoesDoGrupo([
        { autor: "Cliente", texto: "Não mexer no Chapéu Paris até o Natal, por favor", em: "2026-12-03T14:22:10.000Z", doGestor: false },
        { autor: "Luan", texto: "Relatório da semana: ...............", em: "2026-12-03T15:00:00.000Z", doGestor: true },
        { autor: "Cliente", texto: "ok", em: "2026-12-03T16:00:00.000Z", doGestor: false },
    ]);
    assert.equal(ins.length, 1);
    assert.equal(ins[0].id, "WA-202612031422");
    assert.match(ins[0].fonte, /Cliente · 03\/12\/2026/);
});

test("histórico: tarefa cujo problema continuou em D+7 vira correção sem melhora (libera pausar)", () => {
    const h = historicoDasDecisoes([
        { alvo_id: "MLB1", dia: "2026-11-27", acao: "abrir_tarefa_conversao", resultado_d7: { previsao: "confirmou", leitura: "continuou ruim" } },
        { alvo_id: "MLB2", dia: "2026-11-27", acao: "abrir_tarefa_revisao", resultado_d7: { previsao: "nao_confirmou", leitura: "melhorou" } },
        { alvo_id: "MLB3", dia: "2026-11-27", acao: "manter", resultado_d7: { previsao: "confirmou" } },
    ]);
    assert.equal(h.get("MLB1")?.[0].sem_melhora, true);
    assert.equal(h.get("MLB2")?.[0].sem_melhora, false);
    assert.equal(h.has("MLB3"), false);
});
