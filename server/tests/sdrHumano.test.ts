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

test("pediuCancelar e candidatosRetomada", async () => {
  const { pediuCancelar, candidatosRetomada, ESPERAS_RETOMADA } = await import("../src/services/sdrIaEvo");
  assert.equal(pediuCancelar("cara, cancela por favor"), true);
  assert.equal(pediuCancelar("surgiu compromissos"), true);
  assert.equal(pediuCancelar("não vou conseguir hoje"), true);
  assert.equal(pediuCancelar("pode ser às 15h"), false);
  const t0 = Date.UTC(2026, 10, 30, 15, 0);
  const iso = (m: number) => new Date(t0 + m * 60_000).toISOString();
  const msgs = [
    { phone_key: "a", from_me: true, source: "whatsapp", at: iso(0) },
    { phone_key: "a", from_me: false, source: "whatsapp", at: iso(5) },
    { phone_key: "a", from_me: true, source: "ia", at: iso(6) },
    { phone_key: "b", from_me: true, source: "ia", at: iso(6) }, // nunca respondeu: não é retomada (é trilha)
    { phone_key: "c", from_me: false, source: "whatsapp", at: iso(5) },
    { phone_key: "c", from_me: true, source: "ia", at: iso(6) },
    { phone_key: "c", from_me: false, source: "whatsapp", at: iso(7) }, // respondeu: a IA conversa normal
  ];
  assert.deepEqual(candidatosRetomada(msgs, {}, t0 + 30 * 60_000), []);
  assert.deepEqual(candidatosRetomada(msgs, {}, t0 + 6 * 60_000 + ESPERAS_RETOMADA[0]).map((c) => [c.pk, c.n]), [["a", 0]]);
  const est = { a: { base: iso(5), n: 4 } };
  assert.deepEqual(candidatosRetomada(msgs, est, t0 + 5 * 86_400_000), []);
  // Time falou por último ("fico no aguardo", caso José): só com aposTime e depois de 3 h.
  const time = [{ phone_key: "j", from_me: false, source: "whatsapp", at: iso(0), body: "[áudio]" }, { phone_key: "j", from_me: true, source: "whatsapp", at: iso(2), body: "ah perfeito então, fico no aguarde!" }];
  assert.deepEqual(candidatosRetomada(time, {}, t0 + 60 * 60_000, ESPERAS_RETOMADA, true), []);
  assert.deepEqual(candidatosRetomada(time, {}, t0 + 2 * 60_000 + 3 * 3600_000, ESPERAS_RETOMADA, true).map((c) => [c.pk, c.doTime]), [["j", true]]);
  assert.deepEqual(candidatosRetomada(time, {}, t0 + 2 * 60_000 + 3 * 3600_000, ESPERAS_RETOMADA, false), []);
});

test("resposta automática do fluxo do DataCrazy não conta como humano do time", async () => {
  const { ehAvisoDoSistema } = await import("../src/services/sdrIaEvo");
  assert.equal(ehAvisoDoSistema("Tranquilo! Me conta por aqui: qual o seu maior desafio hoje nas vendas do Mercado Livre?"), true);
  assert.equal(ehAvisoDoSistema("Combinado, Thiago! Te ligo daqui a 1 hora."), true);
  assert.equal(ehAvisoDoSistema("Fala meu querido, tudo certo?"), false);
});

test("filtro deixa passar os pacotes da pesquisa de mercado", async () => {
  const { filtrarSaida } = await import("../src/services/sdrIa");
  assert.equal(filtrarSaida("tem pacote de 10 pesquisas por R$ 700,00, 20 por R$ 1.000,00 e 50 por R$ 1.200,00").ok, true);
  assert.equal(filtrarSaida("a gestão custa R$ 2.500 por mês").ok, false);
});

test("faturamento dito na conversa continua valendo depois de muitas mensagens", async () => {
  const { faturamentoDoTexto, caminhoPorFaturamento } = await import("../src/services/sdrIa");
  const hist = [{ de: "lead", texto: "37 mil" }, ...Array.from({ length: 20 }, (_, i) => ({ de: i % 2 ? "lead" : "ia", texto: i % 2 ? "ok" : "show" })), { de: "lead", texto: "Deixa eu ver aqui" }];
  const fat = hist.filter((m) => m.de === "lead").map((m) => faturamentoDoTexto(m.texto)).filter((n) => n != null).pop() ?? null;
  assert.equal(fat, 37000);
  assert.equal(caminhoPorFaturamento(fat), "publicidade");
});

test("casarPorNome liga quem escreve de outro número ao lead recente", async () => {
  const { casarPorNome, veioDoSite } = await import("../src/services/sdrIaEvo");
  const leads = [{ id: "a", name: "Cida Rosa" }, { id: "b", name: "José" }, { id: "c", name: "Bianca" }];
  assert.equal(casarPorNome("Cida Rosa", leads), "a");
  assert.equal(casarPorNome("cida", leads), "a");
  assert.equal(casarPorNome("Marcos", leads), null);
  assert.equal(casarPorNome("Jo", leads), null);
  assert.equal(veioDoSite("Olá, vim atraves do site pois tenho interesse na gestão de publicidade de vocês"), true);
});

test("aceiteVago: 'Pode ser' depois de dois horários fica com o primeiro", async () => {
  const { aceiteVago } = await import("../src/services/sdrIaEvo");
  const conv = [{ nossa: true, texto: "que tal uma conversa com o Kaue por Google Meet?" }, { nossa: true, texto: "tenho hoje às 10h ou hoje às 11h, qual fica melhor pra você?" }, { nossa: false, texto: "Pode ser" }];
  assert.equal(aceiteVago(conv), "hoje às 10h");
  assert.equal(aceiteVago([...conv.slice(0, 2), { nossa: false, texto: "Deixa eu ver aqui" }]), null);
  assert.equal(aceiteVago([{ nossa: true, texto: "faz sentido pra você?" }, { nossa: false, texto: "sim" }]), null);
  assert.equal(aceiteVago([{ nossa: true, texto: "pode ser amanhã às 14h ou amanhã às 15h?" }, { nossa: false, texto: "ok!" }]), "amanhã às 14h");
});

test("catálogo: preço e link de produto cadastrado passam no filtro; outro valor não", async () => {
  const { filtrarSaida, PRODUTOS_PADRAO, limparProdutos, catalogoTexto } = await import("../src/services/sdrIa");
  const novo = limparProdutos([...PRODUTOS_PADRAO, { nome: "Mentoria individual", preco: "R$ 2.500,00", link: "https://pay.hub.la/abc123", entrega: "link", ativo: true }]);
  assert.equal(novo.at(-1)!.ofertas[0].preco, "R$ 2.500,00");
  // Oferta desligada (comunidade R$ 19,90) não passa; ligada (curso R$ 49,90) passa com o link dela.
  assert.equal(filtrarSaida("sai por R$ 19,90 https://pay.hub.la/8gOVgCCISmdd61ii6SdM", undefined, [], novo).ok, false);
  assert.equal(filtrarSaida("fica R$ 49,90 por aqui https://pay.hub.la/zLaTHxmOcdI92s3JrmIZ", undefined, [], novo).ok, true);
  assert.equal(novo.at(-1)!.id, "mentoria-individual");
  assert.equal(filtrarSaida("a mentoria sai por R$ 2.500,00, segue o link https://pay.hub.la/abc123", undefined, [], novo).ok, true);
  assert.equal(filtrarSaida("a mentoria sai por R$ 3.000,00", undefined, [], novo).ok, false);
  assert.equal(filtrarSaida("são 10 pesquisas por R$ 700,00", undefined, [], novo).ok, true);
  assert.match(catalogoTexto(novo, { responsavel: "o Kaue" }), /Pesquisa de mercado \[id: pesquisa\][\s\S]*R\$ 700,00[\s\S]*o Kaue fecha/);
  // Produto desligado: o preço dele deixa de passar.
  const sem = novo.map((p) => (p.id === "mentoria-individual" ? { ...p, ativo: false } : p));
  assert.equal(filtrarSaida("sai por R$ 2.500,00", undefined, [], sem).ok, false);
});

test("pediuTempo: esperar quando o lead pede", async () => {
  const { pediuTempo, candidatosRetomada, ESPERAS_RETOMADA } = await import("../src/services/sdrIaEvo");
  assert.equal(pediuTempo("Deixa eu ver aqui"), "horas");
  assert.equal(pediuTempo("[áudio] vou ver minha agenda, tô aguardando uma pessoa e já te falo"), "horas");
  assert.equal(pediuTempo("amanhã te falo"), "dia");
  assert.equal(pediuTempo("faturo uns 40 mil"), null);
  const t0 = Date.UTC(2026, 11, 2, 14, 0); // 11h em SP
  const iso = (m: number) => new Date(t0 + m * 60_000).toISOString();
  const msgs = [{ phone_key: "x", from_me: false, source: "whatsapp", at: iso(0), body: "deixa eu ver aqui" }, { phone_key: "x", from_me: true, source: "ia", at: iso(1), body: "fica à vontade" }];
  assert.deepEqual(candidatosRetomada(msgs, {}, t0 + 60 * 60_000, ESPERAS_RETOMADA), []); // 40 min não vale
  assert.equal(candidatosRetomada(msgs, {}, t0 + 4 * 3600_000 + 2 * 60_000, ESPERAS_RETOMADA).length, 1);
  const amanha = [{ ...msgs[0], body: "amanhã te falo" }, msgs[1]];
  assert.deepEqual(candidatosRetomada(amanha, {}, t0 + 6 * 3600_000, ESPERAS_RETOMADA), []); // mesmo dia: não
  assert.equal(candidatosRetomada(amanha, {}, t0 + 24 * 3600_000, ESPERAS_RETOMADA).length, 1); // dia seguinte, 11h
});
