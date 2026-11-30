import { test } from "node:test";
import assert from "node:assert/strict";
import { expoeAgenda } from "../src/services/sdrIa";

test("expoeAgenda pega os vazamentos reais e deixa passar o jeito humano", () => {
  assert.equal(expoeAgenda("Os horários certos do Kaue hoje são às 13h, 14h, 15h, 16h e 17h, sempre horas cheias.", "pode às 19h?"), "ofereceu mais de 2 horários");
  assert.equal(expoeAgenda("Hoje o Kaue tem horário livre de 13h até 17h, de 15 em 15 minutos.", ""), "explicou a agenda");
  assert.equal(expoeAgenda("Foi mal a confusão! Fecha às 17h?", ""), "explicou a agenda");
  assert.equal(expoeAgenda("Vou te passar 2 horários pra ficar mais simples: 16h ou 17h?", ""), "narrou o que está fazendo (soa robô)");
  assert.equal(expoeAgenda("Pra facilitar, tenho 16h ou 17h.", ""), "narrou o que está fazendo (soa robô)");
  assert.equal(expoeAgenda("Consigo te encaixar hoje às 14h ou amanhã às 9h, pode ser?", ""), null);
  assert.equal(expoeAgenda("Tenho um horário agora às 11h ou às 13h, qual fica melhor pra você?", ""), null);
  assert.equal(expoeAgenda("19h não consigo, mas tenho 16h ou 17h, fica bom?", "consegue às 19h?"), null);
  assert.equal(expoeAgenda("Fechado, às 14:00 então! Te ligo nesse número.", ""), null);
});

test("extrairJson aguenta texto antes, cerca ```json e cai no texto puro", async () => {
  const { extrairJson } = await import("../src/services/sdrIa");
  const t = 'Amanhã eu tenho às 10h ou às 13h, qual fica melhor pra você?\n\n```json\n{"resposta": "Amanhã eu tenho às 10h ou às 13h, qual fica melhor pra você?", "intencao": "quer_ligacao"}\n```';
  assert.equal(extrairJson(t).resposta, "Amanhã eu tenho às 10h ou às 13h, qual fica melhor pra você?");
  assert.equal(extrairJson(t).intencao, "quer_ligacao");
  assert.equal(extrairJson('{"resposta":"oi","x":{"a":1}}').resposta, "oi");
  assert.equal(extrairJson("Fechado, te ligo às 10h!").resposta, "Fechado, te ligo às 10h!");
  assert.equal(extrairJson('Tenho às 10h\n```json\n{"resposta": "Tenho às 10h", "faturamento_').resposta, "Tenho às 10h");
});

test("respostasDeRobo: humano rápido não conta, automação instantânea conta", async () => {
  const { respostasDeRobo } = await import("../src/services/sdrIaEvo");
  const t = (s: number) => new Date(Date.UTC(2026, 10, 30, 14, 0, s)).toISOString();
  const humano = [{ at: t(0), source: "ia", from_me: true }, { at: t(9), source: "whatsapp", from_me: false }, { at: t(30), source: "ia", from_me: true }, { at: t(41), source: "whatsapp", from_me: false }];
  assert.equal(respostasDeRobo(humano), 0);
  const robo = [{ at: t(0), source: "ia", from_me: true }, { at: t(2), source: "whatsapp", from_me: false }, { at: t(20), source: "ia", from_me: true }, { at: t(21), source: "whatsapp", from_me: false }];
  assert.equal(respostasDeRobo(robo), 2);
});

test("pediuTelefone: só quando o lead pede telefone", async () => {
  const { pediuTelefone } = await import("../src/services/sdrIaEvo");
  assert.equal(pediuTelefone(["prefiro por telefone"]), true);
  assert.equal(pediuTelefone(["pode me ligar amanhã"]), true);
  assert.equal(pediuTelefone(["não consigo vídeo agora"]), true);
  assert.equal(pediuTelefone(["prefiro seguir por mensagem", "e amanhã como está de horário?"]), false);
  assert.equal(pediuTelefone(["não consigo atender agora"]), false);
});

test("tacosEstimado a partir das faixas do formulário", async () => {
  const { tacosEstimado, faixaReais } = await import("../src/services/sdrIaEvo");
  assert.deepEqual(faixaReais("R$ 50.000 - R$ 100.000"), [50000, 100000]);
  assert.deepEqual(faixaReais("R$ 2.000 – R$ 5.000"), [2000, 5000]);
  assert.deepEqual(faixaReais("R$ 5 mil a 20 mil / mês"), [5000, 20000]);
  assert.equal(tacosEstimado("R$ 50.000 - R$ 100.000", "R$ 2.000 – R$ 5.000")?.texto, "entre 2% e 10%");
  assert.equal(tacosEstimado("R$ 30.000 - R$ 50.000", "R$ 5.000 – R$ 20.000 / mês")!.min > 5, true);
  assert.equal(tacosEstimado("R$ 50.000 - R$ 100.000", "Não invisto"), null);
});

test("partesDaResposta quebra em balões e humaniza a pontuação", async () => {
  const { partesDaResposta, humanizar } = await import("../src/services/sdrIaEvo");
  assert.equal(humanizar("Perfeito — seguimos por aqui mesmo!!"), "Perfeito, seguimos por aqui mesmo!");
  assert.equal(humanizar("Show, fechou."), "Show, fechou");
  assert.equal(humanizar("Quem cuida hoje?"), "Quem cuida hoje?");
  const p = partesDaResposta("Perfeito, seguimos por aqui mesmo.\n\nOlhei o que você preencheu. Você fatura entre 50 e 100 mil e investe de 2 a 5 mil em ads, e isso pode te deixar com um TACOS acima dos nossos clientes, que rodam abaixo de 5%. Hoje quem cuida dos seus anúncios?");
  assert.equal(p[0], "Perfeito, seguimos por aqui mesmo");
  assert.ok(p.length >= 3 && p.length <= 4);
  assert.ok(p.every((x) => x.length <= 160));
});
