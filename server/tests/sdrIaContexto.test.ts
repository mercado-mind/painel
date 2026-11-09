import test from "node:test";
import assert from "node:assert/strict";
import { montaContexto, motivoSilencio, ehAgradecimento, ehAudio, ehMidiaSemTexto, papelDe } from "../src/services/sdrIaContexto";
import { calculaNumeros } from "../src/services/sdrIaDiagnostico";

const ficha: any = { leadId: "x", at: "2026-11-09T14:00:00Z", name: "Kaue", phone: "+5519971188365", source: "Instagram", tags: ["Quiz Mercado Livre", "Telefone 19 9999"], attendant: null,
  form: [{ label: "Faturamento mensal", value: "50 a 100 mil" }, { label: "E-mail", value: "a@b.com" }, { label: "Maior dor", value: "anúncios não vendem" }],
  notes: [{ at: null, by: null, text: "Falou que tem sócio. Ligar à tarde." }], businesses: [{ id: "1", pipeline: "SDR", stage: "Lead novo", status: "in_process", movedAt: null }] };

test("contexto traz formulário, dor e notas, sem telefone nem e-mail", () => {
  const c = montaContexto({ ficha, qualif: {}, agenda: null }, "Kaue");
  assert.match(c, /anúncios não vendem/); assert.match(c, /tem sócio/); assert.match(c, /Nenhuma ligação marcada/);
  assert.doesNotMatch(c, /a@b\.com|971188365|E-mail/);
});
test("contexto avisa quando a ligação já está marcada", () => {
  assert.match(montaContexto({ ficha, qualif: {}, agenda: { at: "2026-11-10T18:00:00Z" } }, "Kaue"), /LIGAÇÃO JÁ MARCADA/);
});
test("silêncio: agradecimento com ligação marcada; negócio ganho/perdido; resto responde", () => {
  const ag = { at: "2026-11-10T18:00:00Z" };
  assert.ok(motivoSilencio({ ctx: { ficha, qualif: {}, agenda: ag }, texto: "ok, valeu!", teste: false }));
  assert.equal(motivoSilencio({ ctx: { ficha, qualif: {}, agenda: null }, texto: "ok", teste: false }), null);
  assert.equal(motivoSilencio({ ctx: { ficha, qualif: {}, agenda: ag }, texto: "pode ser mais tarde? só consigo às 15h", teste: false }), null);
  const ganho = { ...ficha, businesses: [{ ...ficha.businesses[0], status: "won" }] };
  assert.equal(motivoSilencio({ ctx: { ficha: ganho, qualif: {}, agenda: null }, texto: "oi", teste: false })?.ignoravel, true);
  const perdido = { ...ficha, businesses: [{ ...ficha.businesses[0], status: "lost" }] };
  assert.ok(motivoSilencio({ ctx: { ficha: perdido, qualif: {}, agenda: null }, texto: "oi", teste: false }));
  const misto = { ...ficha, businesses: [{ ...ficha.businesses[0], status: "lost" }, { ...ficha.businesses[0], status: "in_process" }] };
  assert.equal(motivoSilencio({ ctx: { ficha: misto, qualif: {}, agenda: null }, texto: "oi", teste: false }), null);
});
test("agradecimento e áudio", () => {
  for (const t of ["ok", "Valeu!", "👍", "blz", "obrigado"]) assert.equal(ehAgradecimento(t), true, t);
  for (const t of ["ok mas e o valor?", "pode ser 15h", ""]) assert.equal(ehAgradecimento(t), false, t);
  assert.equal(ehAudio({ body: "", type: "ptt" }), true);
  assert.equal(ehAudio({ body: "oi", type: "audio" }), false);
  assert.equal(ehMidiaSemTexto({ body: "", type: "image" }), true);
  assert.equal(ehMidiaSemTexto({ body: "", type: "audio" }), false);
});
test("papel da mensagem: lead, template, ia, henrique", () => {
  const n = (t: unknown) => String(t).trim();
  assert.equal(papelDe({ inbound: true, auto_msg: false }, "oi", [], n), "lead");
  assert.equal(papelDe({ inbound: false, auto_msg: true }, "x", [], n), "template");
  assert.equal(papelDe({ inbound: false, auto_msg: false }, "feito", ["feito"], n), "ia");
  assert.equal(papelDe({ inbound: false, auto_msg: false }, "feito", [], n), "henrique");
});
test("números do diagnóstico", () => {
  const h: any[] = [];
  const n = calculaNumeros([
    { at: "a", leadId: "1", nome: "A", acao: "respondeu", motivo: "respondeu e marcou ligação 10/11", lead: "", ligacao: "10/11", tokens: 100, historico: h, intencao: "quer_ligacao" },
    { at: "a", leadId: "1", nome: "A", acao: "silencio", motivo: "x", lead: "", historico: h },
    { at: "a", leadId: "2", nome: "B", acao: "erro", motivo: "y", lead: "", historico: h, bloqueada: true },
  ]);
  assert.deepEqual([n.conversas, n.respostas, n.silencios, n.erros, n.ligacoes, n.filtroBarrou, n.tokens], [2, 1, 1, 1, 1, 1, 100]);
});
