// Testes sem rede: fetch falso que simula o Redis e registra as chamadas à API do Instagram.
const test = require("node:test");
const assert = require("node:assert");
const crypto = require("crypto");
const { Readable } = require("stream");

const SEGREDO = "segredo-de-teste";
process.env.IG_APP_SECRET = SEGREDO;
process.env.IG_ACCESS_TOKEN = "token-de-teste";
process.env.KV_REST_API_URL = "https://redis.teste";
process.env.KV_REST_API_TOKEN = "x";

let banco, chamadas, redisFora, respostaApi;
function reiniciar() { banco = new Map(); chamadas = []; redisFora = false; respostaApi = () => ({ status: 200, body: {} }); }
const json = (status, body) => ({ ok: status < 400, status, json: async () => body });

global.fetch = async (url, opts = {}) => {
  if (String(url).startsWith("https://redis.teste")) {
    if (redisFora) throw new Error("fora");
    const [cmd, chave, ...resto] = JSON.parse(opts.body);
    if (cmd === "SET") {
      if (resto.includes("NX") && banco.has(chave)) return json(200, { result: null });
      banco.set(chave, resto[0]);
      return json(200, { result: "OK" });
    }
    if (cmd === "GET") return json(200, { result: banco.get(chave) ?? null });
    if (cmd === "DEL") { banco.delete(chave); return json(200, { result: 1 }); }
    if (cmd === "INCR") { const n = Number(banco.get(chave) || 0) + 1; banco.set(chave, String(n)); return json(200, { result: n }); }
    if (cmd === "EXPIRE") return json(200, { result: 1 });
    if (cmd === "MGET") return json(200, { result: [chave, ...resto].map((k) => banco.get(k) ?? null) });
    throw new Error(`cmd ${cmd}`);
  }
  chamadas.push({ url: String(url), corpo: opts.body ? JSON.parse(opts.body) : null });
  const r = respostaApi(String(url), opts);
  return json(r.status, r.body);
};

require("../materiais.json").BLACK01 = { nome: "o teste", titulo: "teste", pdf: "https://x", botao: "Quero" };
const handler = require("../api/ig");
const handlerConvite = require("../api/convite");
const status = require("../api/status");
const TEXTOS = require("../textos.json");

async function post(entry) {
  const raw = Buffer.from(JSON.stringify({ entry: [entry] }));
  const req = Readable.from([raw]);
  req.method = "POST";
  req.headers = { "x-hub-signature-256": "sha256=" + crypto.createHmac("sha256", SEGREDO).update(raw).digest("hex") };
  const res = { status(c) { this.c = c; return this; }, send() { return this; }, end() { return this; } };
  await handler(req, res);
  assert.strictEqual(res.c, 200);
}
const comentario = (id, texto, extra = {}) => post({ id: "ME", changes: [{ field: "comments", value: { id, text: texto, from: { id: "U1", username: "pessoa" }, media: { id: "M1" }, ...extra } }] });
const direct = (m) => post({ id: "ME", messaging: [{ sender: { id: "U1" }, ...m }] });
const dm = () => chamadas.filter((c) => c.url.endsWith("/me/messages"));
const publica = () => chamadas.filter((c) => c.url.includes("/replies"));
const conta = (n) => Number(banco.get(`c:${new Date().toISOString().slice(0, 10)}:${n}`) || 0);

test.beforeEach(() => {
  reiniciar();
  delete process.env.MODO_TODOS; delete process.env.IG_DESLIGADO; delete process.env.EXCLUIR_USUARIOS;
});

test("reconhece código, com e sem espaço, e ignora palavra parecida", () => {
  const { palavra } = handler;
  assert.strictEqual(palavra("full"), "FULL");
  assert.strictEqual(palavra("Vilão!"), "VILAO");
  assert.strictEqual(palavra("fullfilment"), null);
  assert.strictEqual(palavra("🔥🔥"), null);
  assert.strictEqual(palavra("black01"), "BLACK01");
  assert.strictEqual(palavra("quero o Black 01 por favor"), "BLACK01");
  assert.strictEqual(palavra("black"), null);
});

test("direct: código com espaço também vale sozinho", async () => {
  await direct({ message: { mid: "m9", text: "black 01" } });
  assert.strictEqual(dm().length, 1);
});

test("modo sombra: comentário comum não envia nada, só conta", async () => {
  await comentario("c1", "Que energia 🔥");
  assert.strictEqual(chamadas.length, 0);
  assert.strictEqual(conta("geral_sombra"), 1);
  assert.strictEqual(conta("comentario"), 1);
});

test("modo sombra: código continua funcionando como hoje", async () => {
  await comentario("c1", "FULL");
  assert.strictEqual(dm().length, 1);
  assert.strictEqual(dm()[0].corpo.recipient.comment_id, "c1");
  assert.strictEqual(publica().length, 1);
  assert.ok(TEXTOS.publico_material.includes(publica()[0].corpo.message));
});

test("ativo: comentário comum recebe direct com botões e depois resposta pública", async () => {
  process.env.MODO_TODOS = "ativo";
  await comentario("c1", "🔥🔥🔥");
  assert.strictEqual(dm().length, 1);
  const botoes = dm()[0].corpo.message.attachment.payload.buttons.map((b) => b.payload);
  assert.deepStrictEqual(botoes, ["VENDE:SIM", "VENDE:NAO"]);
  assert.ok(TEXTOS.publico_geral.includes(publica()[0].corpo.message));
  assert.ok(chamadas.indexOf(dm()[0]) < chamadas.indexOf(publica()[0]));
});

test("ativo: direct recusado não gera resposta pública", async () => {
  process.env.MODO_TODOS = "ativo";
  respostaApi = () => ({ status: 400, body: { error: { code: 100 } } });
  await comentario("c1", "boa");
  assert.strictEqual(publica().length, 0);
  assert.strictEqual(conta("geral_falhou"), 1);
});

test("webhook repetido não responde duas vezes", async () => {
  process.env.MODO_TODOS = "ativo";
  await comentario("c1", "boa");
  await comentario("c1", "boa");
  assert.strictEqual(dm().length, 1);
  assert.strictEqual(conta("geral_repetido"), 1);
});

test("mesma pessoa recebe só 1 resposta geral em 24 h", async () => {
  process.env.MODO_TODOS = "ativo";
  await comentario("c1", "boa");
  await comentario("c2", "show");
  assert.strictEqual(dm().length, 1);
  assert.strictEqual(conta("geral_pessoa_24h"), 1);
});

test("código ainda funciona depois de a pessoa receber resposta geral", async () => {
  process.env.MODO_TODOS = "ativo";
  await comentario("c1", "boa");
  await comentario("c2", "FULL");
  assert.strictEqual(dm().length, 2);
});

test("não responde: próprio perfil, sem autor, em cadeia, excluído, reclamação", async () => {
  process.env.MODO_TODOS = "ativo";
  process.env.EXCLUIR_USUARIOS = "mercado.mind, Pessoa";
  await post({ id: "ME", changes: [{ field: "comments", value: { id: "a", text: "oi", from: { id: "ME" } } }] });
  await post({ id: "ME", changes: [{ field: "comments", value: { id: "b", text: "oi" } }] });
  await comentario("c", "boa", { parent_id: "x" });
  await comentario("d", "oi");
  delete process.env.EXCLUIR_USUARIOS;
  await comentario("e", "Isso é golpe");
  assert.strictEqual(chamadas.length, 0);
  assert.strictEqual(conta("cadeia"), 1);
  assert.strictEqual(conta("geral_excluido"), 1);
  await comentario("f", "FULL esses caras são golpistas");
  assert.strictEqual(chamadas.length, 0);
  assert.strictEqual(conta("silencio"), 2);
});

test("teto por post para no limite e não queima a pessoa", async () => {
  process.env.MODO_TODOS = "ativo";
  process.env.TETO_POST_HORA = "2";
  for (let i = 0; i < 4; i++) await post({ id: "ME", changes: [{ field: "comments", value: { id: `c${i}`, text: "boa", from: { id: `U${i}` }, media: { id: "M1" } } }] });
  delete process.env.TETO_POST_HORA;
  assert.strictEqual(dm().length, 2);
  assert.strictEqual(conta("geral_teto"), 2);
});

test("disjuntor: 3 erros de bloqueio param os envios", async () => {
  process.env.MODO_TODOS = "ativo";
  respostaApi = () => ({ status: 400, body: { error: { code: 368 } } });
  for (let i = 0; i < 3; i++) await post({ id: "ME", changes: [{ field: "comments", value: { id: `c${i}`, text: "boa", from: { id: `U${i}` } } }] });
  const antes = chamadas.length;
  await post({ id: "ME", changes: [{ field: "comments", value: { id: "c9", text: "boa", from: { id: "U9" } } }] });
  await post({ id: "ME", changes: [{ field: "comments", value: { id: "c10", text: "FULL", from: { id: "U10" } } }] });
  assert.strictEqual(chamadas.length, antes);
  assert.ok(conta("geral_disjuntor") >= 1);
});

test("direct aceito com público bloqueado acumula e abre o disjuntor", async () => {
  process.env.MODO_TODOS = "ativo";
  respostaApi = (url) => (url.includes("/replies") ? { status: 400, body: { error: { code: 368 } } } : { status: 200, body: {} });
  for (let i = 0; i < 3; i++) await post({ id: "ME", changes: [{ field: "comments", value: { id: `c${i}`, text: "boa", from: { id: `U${i}` } } }] });
  const antes = chamadas.length;
  await post({ id: "ME", changes: [{ field: "comments", value: { id: "c9", text: "boa", from: { id: "U9" } } }] });
  assert.strictEqual(chamadas.length, antes);
  await post({ id: "ME", messaging: [{ sender: { id: "U1" }, postback: { mid: "z", payload: "MATERIAL:FULL" } }] });
  assert.strictEqual(chamadas.length, antes);
});

test("envio em dois formatos conta um erro só", async () => {
  process.env.MODO_TODOS = "ativo";
  respostaApi = () => ({ status: 400, body: { error: { code: 368 } } });
  await comentario("c1", "FULL");
  assert.strictEqual(banco.get("erros"), "1");
  assert.strictEqual(dm().length, 1);
});

test("código em cadeia e pedido repetido funcionam como hoje", async () => {
  await comentario("c1", "FULL", { parent_id: "x" });
  await comentario("c2", "FULL");
  assert.strictEqual(dm().length, 2);
});

test("IG_DESLIGADO aceita espaço; PARAR sem Redis não confirma", async () => {
  process.env.IG_DESLIGADO = " 1 ";
  await comentario("c1", "FULL");
  assert.strictEqual(chamadas.length, 0);
  delete process.env.IG_DESLIGADO;
  redisFora = true;
  await direct({ message: { mid: "m1", text: "parar" } });
  assert.strictEqual(chamadas.length, 0);
});

test("erro comum de destinatário não abre o disjuntor", async () => {
  process.env.MODO_TODOS = "ativo";
  respostaApi = () => ({ status: 400, body: { error: { code: 10 } } });
  for (let i = 0; i < 5; i++) await post({ id: "ME", changes: [{ field: "comments", value: { id: `c${i}`, text: "boa", from: { id: `U${i}` } } }] });
  assert.strictEqual(conta("geral_disjuntor"), 0);
});

test("sem Redis: geral não responde, código continua", async () => {
  process.env.MODO_TODOS = "ativo";
  redisFora = true;
  await comentario("c1", "boa");
  assert.strictEqual(chamadas.length, 0);
  await comentario("c2", "FULL");
  assert.strictEqual(dm().length, 1);
});

test("IG_DESLIGADO para tudo", async () => {
  process.env.MODO_TODOS = "ativo";
  process.env.IG_DESLIGADO = "1";
  await comentario("c1", "FULL");
  await direct({ postback: { mid: "m1", payload: "MATERIAL:FULL" } });
  assert.strictEqual(chamadas.length, 0);
});

test("funil: cada botão leva ao passo certo e responde uma vez", async () => {
  const payloadDe = (i) => dm()[i].corpo.message.attachment.payload;
  await direct({ postback: { mid: "m1", payload: "VENDE:SIM" } });
  await direct({ postback: { mid: "m1", payload: "VENDE:SIM" } });
  assert.strictEqual(dm().length, 1);
  assert.strictEqual(payloadDe(0).text, TEXTOS.direct_faturamento);
  assert.deepStrictEqual(payloadDe(0).buttons.map((b) => b.payload), ["FAT:BAIXO", "FAT:MEDIO", "FAT:ALTO"]);
  assert.ok(payloadDe(0).buttons.every((b) => b.title.length <= 20));
  // 02/12: sem grupo grátis no direct; quem não chega ao diagnóstico ganha um material pela página (deixa o WhatsApp).
  await direct({ postback: { mid: "m2", payload: "VENDE:NAO" } });
  assert.strictEqual(payloadDe(1).text, TEXTOS.direct_material_nao_vende);
  assert.ok(payloadDe(1).buttons[0].url.endsWith("/imagens"));
  await direct({ postback: { mid: "m3", payload: "FAT:BAIXO" } });
  assert.strictEqual(payloadDe(2).text, TEXTOS.direct_material_vende);
  assert.ok(payloadDe(2).buttons[0].url.endsWith("/vilao"));
  await direct({ postback: { mid: "m4", payload: "FAT:MEDIO" } });
  assert.strictEqual(payloadDe(3).text, TEXTOS.direct_diagnostico);
  await direct({ postback: { mid: "m5", payload: "FAT:ALTO" } });
  assert.strictEqual(payloadDe(4).text, TEXTOS.direct_diagnostico);
  assert.ok(payloadDe(4).buttons[0].url.endsWith("/diagnostico"));
  assert.strictEqual(conta("fat_alto"), 1);
});

test("direct: palavra no meio da conversa não dispara; código sozinho dispara", async () => {
  await direct({ message: { mid: "m1", text: "quais imagens eu uso no anúncio?" } });
  assert.strictEqual(dm().length, 0);
  await direct({ message: { mid: "m2", text: "imagens" } });
  assert.strictEqual(dm().length, 1);
});

test("PARAR suprime resposta geral, e o código pedido de propósito ainda funciona", async () => {
  process.env.MODO_TODOS = "ativo";
  await direct({ message: { mid: "m1", text: "Parar" } });
  assert.strictEqual(dm()[0].corpo.message.text, TEXTOS.direct_parou);
  await comentario("c1", "boa");
  assert.strictEqual(dm().length, 1);
  assert.strictEqual(conta("geral_parou"), 1);
  await comentario("c2", "FULL");
  assert.strictEqual(dm().length, 2);
});

test("modo setup foi removido e verify token vazio não aceita", async () => {
  const res = { status(c) { this.c = c; return this; }, send() { return this; } };
  process.env.VERIFY_TOKEN = "abc";
  await handler({ method: "GET", query: { "hub.mode": "setup", "hub.verify_token": "abc" } }, res);
  assert.strictEqual(res.c, 403);
  delete process.env.VERIFY_TOKEN;
  await handler({ method: "GET", query: { "hub.mode": "subscribe" } }, res);
  assert.strictEqual(res.c, 403);
  assert.strictEqual(chamadas.length, 0);
});

test("status exige token e não expõe usuário", async () => {
  const res = { status(c) { this.c = c; return this; }, send() { return this; }, json(b) { this.b = b; return this; } };
  process.env.STATUS_TOKEN = "t";
  await status({ headers: {} }, res);
  assert.strictEqual(res.c, 403);
  await comentario("c1", "boa");
  await status({ headers: { authorization: "Bearer t" } }, res);
  assert.strictEqual(res.c, 200);
  assert.strictEqual(res.b.modo, "sombra");
  assert.ok(!JSON.stringify(res.b).includes("U1"));
  assert.ok(![...banco.keys()].some((k) => k.includes("U1")));
});

test("textos respeitam os limites do Instagram", () => {
  for (const t of TEXTOS.direct_abertura) assert.ok(Buffer.byteLength(t) <= 640, t);
  for (const f of [...TEXTOS.publico_material, ...TEXTOS.publico_geral]) assert.ok(f.length <= 45, f);
  assert.strictEqual(typeof handlerConvite, "function");
});
