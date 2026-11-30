import test from "node:test";
import assert from "node:assert/strict";
import { parseWebhook, secretOk, webhookSecret, numeroEvo, digitando, enviarTexto } from "../src/services/sdrEvolution";
import { decidir, historico, type WaRow } from "../src/services/sdrIaEvo";
import { horarioDeLigar, textoAlerta, telefoneLegivel, camposDoLead } from "../src/services/sdrAlerta";
import { caminhoPorFaturamento, faturamentoDoQuiz, cleanIaCfg } from "../src/services/sdrIa";
import { bloqueadoPorTag } from "../src/services/sdrIaRunner";

const env = { EVOLUTION_API_KEY: "chave-teste" } as any;
const H = 3600_000;
// 26/11/2026 é quinta. Brasília = UTC-3.
const br = (iso: string) => Date.parse(`${iso}-03:00`);

test("webhook: lê só conversa privada, pega o telefone do remoteJidAlt quando vem lid", () => {
  const body = { event: "messages.upsert", instance: "MM SDR", data: [
    { key: { id: "A1", remoteJid: "5519971188365@s.whatsapp.net", fromMe: false }, pushName: "Kaue", message: { conversation: "oi" }, messageTimestamp: 1795700000 },
    { key: { id: "A2", remoteJid: "120363000@g.us", fromMe: false }, message: { conversation: "grupo" } },
    { key: { id: "A3", remoteJid: "123@lid", remoteJidAlt: "5511988887777@s.whatsapp.net", fromMe: true }, message: { extendedTextMessage: { text: "resposta" } } },
    { key: { id: "A4", remoteJid: "status@broadcast" }, message: { conversation: "x" } },
  ] };
  const m = parseWebhook(body);
  assert.equal(m.length, 2);
  assert.deepEqual([m[0].id, m[0].phone_key, m[0].from_me, m[0].body, m[0].instance], ["A1", "1971188365", false, "oi", "MM SDR"]);
  assert.equal(m[0].at, new Date(1795700000 * 1000).toISOString());
  assert.deepEqual([m[1].phone, m[1].from_me, m[1].body], ["5511988887777", true, "resposta"]);
  assert.equal(parseWebhook({ event: "connection.update", instance: "x", data: {} }).length, 0);
  assert.equal(parseWebhook({ event: "MESSAGES_UPSERT", instance: "x", data: { key: { id: "B", remoteJid: "5519999999999@s.whatsapp.net" }, message: { audioMessage: {} } } })[0].body, "[áudio]");
});

test("segredo do webhook: derivado da chave, comparação exata", () => {
  const s = webhookSecret(env)!;
  assert.equal(s.length, 64);
  assert.equal(secretOk(s, env), true);
  assert.equal(secretOk(s.slice(1), env), false);
  assert.equal(secretOk("", env), false);
  assert.equal(secretOk("qualquer", {} as any), false); // sem chave: webhook fechado
});

test("número para o Evolution e tempo de digitando", () => {
  assert.equal(numeroEvo("19971188365"), "5519971188365");
  assert.equal(numeroEvo("5519971188365"), "5519971188365");
  assert.ok(digitando("oi") >= 1500 && digitando("x".repeat(5000)) === 9000);
});

test("envio pelo Evolution: manda número, texto e delay; devolve o id", async () => {
  let chamada: any = null;
  const fake: any = async (url: string, init: any) => { chamada = { url, body: JSON.parse(init.body), key: init.headers.apikey }; return { ok: true, json: async () => ({ key: { id: "MSG1" } }) }; };
  const r = await enviarTexto("MM SDR", "19971188365", "Olá!", { url: "https://evo.test", key: "k" }, fake);
  assert.deepEqual(r, { ok: true, id: "MSG1" });
  assert.equal(chamada.url, "https://evo.test/message/sendText/MM%20SDR");
  assert.equal(chamada.body.number, "5519971188365");
  assert.equal(chamada.key, "k");
  const falha: any = async () => ({ ok: false, status: 500, json: async () => ({}) });
  assert.equal((await enviarTexto("MM SDR", "1", "x", { url: "https://evo.test", key: "k" }, falha)).ok, false);
  assert.equal((await enviarTexto("MM SDR", "1", "x", null)).ok, false);
});

const row = (id: string, fromMe: boolean, at: number, source = "whatsapp", body = "msg"): WaRow => ({ id, phone_key: "1971188365", lead_id: null, from_me: fromMe, source, body, at: new Date(at).toISOString() });

test("decidir: responde só quando o lead falou por último, dentro de 23 h", () => {
  const now = br("2026-11-26T10:00:00");
  assert.equal(decidir([row("1", false, now - 60_000)], now, false).ok, true);
  assert.equal(decidir([row("1", false, now - 60_000), row("2", true, now - 30_000, "ia")], now, false).ok, false);
  assert.equal(decidir([row("1", false, now - 24 * H)], now, false).ok, false);
  assert.equal(decidir([], now, false).ok, false);
});

test("decidir: template antes da resposta do lead NÃO conta como humano; resposta manual depois do lead conta", () => {
  const now = br("2026-11-26T10:00:00");
  // Template do 1º contato (saiu antes de o lead falar) e o lead respondeu: a IA responde.
  assert.equal(decidir([row("t", true, now - 20 * 60_000), row("l", false, now - 60_000)], now, false).ok, true);
  // Lead falou, alguém do time respondeu pelo app, o lead falou de novo: a IA fica quieta (humano assumiu).
  const conv = [row("l1", false, now - 50 * 60_000), row("h", true, now - 40 * 60_000), row("l2", false, now - 60_000)];
  const d = decidir(conv, now, false);
  assert.equal(d.ok, false);
  assert.match(String(d.motivo), /time respondeu/);
  // No escopo de teste a IA responde mesmo assim.
  assert.equal(decidir(conv, now, true).ok, true);
  // Mensagem da própria IA não é "humano".
  assert.equal(decidir([row("l1", false, now - 50 * 60_000), row("ia", true, now - 40 * 60_000, "ia"), row("l2", false, now - 60_000)], now, false).ok, true);
  // Humano há mais de 3 h: a IA volta.
  assert.equal(decidir([row("l1", false, now - 5 * H), row("h", true, now - 4 * H), row("l2", false, now - 60_000)], now, false).ok, true);
});

test("histórico em ordem, sem mensagens vazias, nosso número como 'ia'", () => {
  const now = Date.now();
  const h = historico([row("2", true, now - 1000, "ia", "tudo bem?"), row("1", false, now - 2000, "whatsapp", "oi"), row("3", false, now, "whatsapp", " ")]);
  assert.deepEqual(h, [{ de: "lead", texto: "oi" }, { de: "ia", texto: "tudo bem?" }]);
});

test("horário de ligar: seg a sex, 08h15 até 17h (Brasília)", () => {
  assert.equal(horarioDeLigar(br("2026-11-26T08:15:00")), true);
  assert.equal(horarioDeLigar(br("2026-11-26T08:14:00")), false);
  assert.equal(horarioDeLigar(br("2026-11-26T16:59:00")), true);
  assert.equal(horarioDeLigar(br("2026-11-26T17:00:00")), false);
  assert.equal(horarioDeLigar(br("2026-11-28T10:00:00")), false); // sábado
  assert.equal(horarioDeLigar(br("2026-11-29T10:00:00")), false); // domingo
});

test("texto do alerta: nome, faturamento, telefone e as próximas tentativas", () => {
  const t = textoAlerta({ nome: "Carla", telefone: "+55 19 99711-8836", faturamento: "50–100k", vende: "capinhas", marketplace: null, anuncio: "AD 12" }, br("2026-11-26T10:00:00"));
  assert.match(t, /Carla\* · fatura 50–100k/);
  assert.match(t, /Ligar: \+55 19 99711-8836/);
  assert.match(t, /10:10 e às 10:30/);
  assert.doesNotMatch(t, /Onde:/);
  assert.equal(telefoneLegivel("5519997118836"), "+55 19 99711-8836");
  assert.equal(telefoneLegivel("19997118836"), "+55 19 99711-8836");
  assert.equal(telefoneLegivel(""), null);
  assert.deepEqual(camposDoLead({ additionalFields: [{ additionalField: { name: "Faturamento" }, value: "de_r$_30_mil_a_r$_50_mil" }, { additionalField: { name: "Vazio" }, value: "" }] }), [{ label: "Faturamento", value: "de r$ 30 mil a r$ 50 mil" }]);
});

test("diagnóstico presencial desligado: R$ 100 mil+ segue como publicidade; tag Presencial não bloqueia a IA", () => {
  assert.equal(caminhoPorFaturamento(150_000), "publicidade");
  assert.equal(caminhoPorFaturamento(150_000, undefined, true), "diagnostico_presencial");
  assert.equal(caminhoPorFaturamento(20_000), "comunidade");
  assert.equal(caminhoPorFaturamento(faturamentoDoQuiz("Não fatura")), "curso");
  assert.equal(caminhoPorFaturamento(faturamentoDoQuiz("30–50k")), "publicidade");
  assert.equal(faturamentoDoQuiz("Não informado"), null);
  const cfg = cleanIaCfg({});
  assert.equal(cfg.presencialAtivo, false);
  assert.equal(cfg.canal, "datacrazy");
  assert.equal(cleanIaCfg({ canal: "evolution" }).canal, "evolution");
  assert.equal(cleanIaCfg({ canal: "outro" }).canal, "datacrazy");
  assert.equal(bloqueadoPorTag(["Presencial 100k+"], cfg), false);
  assert.equal(bloqueadoPorTag([{ name: "Não contatar" }], cfg), true);
  assert.equal(bloqueadoPorTag(["Presencial 100k+"], { presencialAtivo: true }), true);
});

test("ficha: mensagens do Evolution entram na conversa sem duplicar o espelho do DataCrazy", async () => {
  const { juntarMensagens } = await import("../src/services/sdrEvolution");
  const dc = { at: "2026-11-26T13:00:30.000Z", items: [{ at: "2026-11-26T13:00:05.000Z", from: "lead" as const, text: "oi" }] };
  const wa = [
    { body: "oi", at: "2026-11-26T13:00:20.000Z", from_me: false, source: "whatsapp" },
    { body: "Oi! O que você vende?", at: "2026-11-26T13:00:40.000Z", from_me: true, source: "ia" },
  ];
  const r: any = juntarMensagens(dc, wa);
  assert.equal(r.items.length, 2);
  assert.deepEqual(r.items.map((m: any) => [m.from, m.ia === true]), [["lead", false], ["nos", true]]);
  assert.equal(juntarMensagens(null, []), null);
  assert.equal((juntarMensagens(null, wa) as any).items.length, 2);
});

test("revisão: reação, apagada e edição (as duas formas) não acordam a IA; temporária e visualização única são lidas", () => {
  const base = (id: string, message: any, extra: any = {}) => ({ key: { id, remoteJid: "5519971188365@s.whatsapp.net", fromMe: false, ...extra }, message, messageTimestamp: 1795700000 });
  const m = parseWebhook({ event: "messages.upsert", instance: "X", data: [
    base("R", { reactionMessage: { text: "👍" } }),
    base("P", { protocolMessage: { type: 0 } }),
    base("E", { ephemeralMessage: { message: { extendedTextMessage: { text: "tenho interesse" } } } }),
    base("V", { viewOnceMessageV2: { message: { imageMessage: { caption: "print" } } } }),
    base("ED", { editedMessage: { message: { protocolMessage: { editedMessage: { conversation: "texto corrigido" } } } } }),
    base("ED2", { protocolMessage: { editedMessage: { conversation: "outra correção" } } }),
    base("G", { conversation: "no grupo" }, { remoteJid: "120363@g.us", participant: "5519971188365@s.whatsapp.net" }),
    base("S", { conversation: "status" }, { remoteJid: "status@broadcast", remoteJidAlt: "5519971188365@s.whatsapp.net" }),
    base("N", { conversation: "canal" }, { remoteJid: "1203@newsletter" }),
    { key: { id: "L", remoteJid: "5519971188365@s.whatsapp.net" }, message: { conversation: "long" }, messageTimestamp: { low: 1795700000, high: 0 } },
  ] });
  assert.deepEqual(m.map((x) => [x.id, x.body]), [["E", "tenho interesse"], ["V", "[imagem] print"], ["L", "long"]]);
  assert.equal(m[2].at, new Date(1795700000 * 1000).toISOString());
});

test("revisão: humano pela caixa do DataCrazy também cala a IA (mesma regra do app)", async () => {
  const { humanoAssumiu } = await import("../src/services/sdrIaEvo");
  const now = br("2026-11-26T10:00:00");
  const f = (min: number, nossa: boolean, humana = nossa) => ({ at: new Date(now - min * 60_000).toISOString(), nossa, humana });
  assert.equal(humanoAssumiu([f(50, false), f(40, true), f(1, false)], now), true);
  assert.equal(humanoAssumiu([f(50, true), f(1, false)], now), false); // template antes do lead
  assert.equal(humanoAssumiu([f(50, false), f(40, true, false), f(1, false)], now), false); // automático
  assert.equal(humanoAssumiu([f(300, false), f(240, true), f(1, false)], now), false); // há mais de 3 h
});

test("revisão: faturamento do quiz com milhão e 'não faturo'", () => {
  assert.equal(faturamentoDoQuiz("acima_de_r$_1_milhao"), 1_500_000);
  assert.equal(faturamentoDoQuiz("de_r$_100_mil_a_r$_1_milhao"), 550_000);
  assert.equal(faturamentoDoQuiz("nao_faturo_ainda"), 0);
  assert.equal(faturamentoDoQuiz("de_r$_30_mil_a_r$_50_mil"), 40_000);
  assert.equal(faturamentoDoQuiz("de R$ 5000 a R$ 10000"), 7_500); // valor em reais não vira milhar
});

test("revisão: ordem por tempo real, não por texto", () => {
  const h = historico([
    { id: "a", phone_key: "1", lead_id: null, from_me: true, source: "ia", body: "segunda", at: "2026-11-26T12:00:05.300+00:00" },
    { id: "b", phone_key: "1", lead_id: null, from_me: false, source: "whatsapp", body: "primeira", at: "2026-11-26T12:00:05+00:00" },
  ]);
  assert.deepEqual(h.map((x) => x.texto), ["primeira", "segunda"]);
});

test("digitando antes de enviar: presença 'composing' e envio sem segundo atraso", async () => {
  const { mostrarDigitando } = await import("../src/services/sdrEvolution");
  const chamadas: any[] = [];
  const fake: any = async (url: string, init: any) => { chamadas.push({ url, body: JSON.parse(init.body) }); return { ok: true, json: async () => ({ key: { id: "X" } }) }; };
  await mostrarDigitando("MM ATENDIMENTO", "19971188365", 3000, { url: "https://evo.test", key: "k" }, fake);
  await enviarTexto("MM ATENDIMENTO", "19971188365", "Olá", { url: "https://evo.test", key: "k" }, fake, 0);
  assert.equal(chamadas[0].url, "https://evo.test/chat/sendPresence/MM%20ATENDIMENTO");
  assert.deepEqual(chamadas[0].body, { number: "5519971188365", presence: "composing", delay: 3000 });
  assert.equal(chamadas[1].body.delay, 0);
});

import { filtrarSaida } from "../src/services/sdrIa";
test("filtro de saída: deixa passar oferta da comunidade/curso e parâmetros em %, barra preço da gestão", () => {
  assert.equal(filtrarSaida("A comunidade custa R$ 47,90 (pagamento único). Link: https://pay.hub.la/hNpXgeggm8FxyBckZm9a").ok, true);
  assert.equal(filtrarSaida("O curso sai por R$ 97,90 em até 12x: https://pay.hub.la/4R0DxqT0c36UALa4fmz5").ok, true);
  assert.equal(filtrarSaida("Usamos conversão de referência de 4% e custo por clique de no máximo 1% do preço.").ok, true);
  assert.equal(filtrarSaida("A gestão custa R$ 1.500 por mês").ok, false);
  assert.equal(filtrarSaida("Veja em https://site-estranho.com").ok, false);
});

test("botões dos templates viram ação conhecida", async () => {
  const { botaoDoLead } = await import("../src/services/sdrIaEvo");
  assert.equal(botaoDoLead("Pode ligar agora"), "ligar");
  assert.equal(botaoDoLead("Pode me ligar"), "ligar");
  assert.equal(botaoDoLead("Quero a análise gratuita"), "analise");
  assert.equal(botaoDoLead("Quero a análise"), "analise");
  assert.equal(botaoDoLead("Quero saber"), "analise");
  assert.equal(botaoDoLead("Agora não"), "depois");
  assert.equal(botaoDoLead("Ainda não"), "depois");
  assert.equal(botaoDoLead("Mais tarde hoje"), "horario");
  assert.equal(botaoDoLead("Amanhã cedo"), "horario");
  assert.equal(botaoDoLead("pode me ligar amanhã às 10h, hoje não dá"), null);
  assert.equal(botaoDoLead("quanto custa?"), null);
});

test("resposta em até 4 mensagens, sem ponto final no fim", async () => {
  const { partesDaResposta } = await import("../src/services/sdrIaEvo");
  assert.deepEqual(partesDaResposta("Show!\n\nTe ligo às 10h."), ["Show!", "Te ligo às 10h"]);
  assert.deepEqual(partesDaResposta("uma só"), ["uma só"]);
  assert.equal(partesDaResposta("a\n\nb\n\nc\n\nd\n\ne").length, 4);
});
