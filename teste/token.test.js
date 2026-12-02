// Testes sem rede da renovação do token.
const test = require("node:test");
const assert = require("node:assert");

process.env.IG_APP_SECRET = "segredo-de-teste";
process.env.IG_ACCESS_TOKEN = "token-da-variavel";
process.env.KV_REST_API_URL = "https://redis.teste";
process.env.KV_REST_API_TOKEN = "x";

let banco, urls, respostaMeta, redisFora, logs;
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
    throw new Error(`cmd ${cmd}`);
  }
  urls.push(String(url));
  const r = respostaMeta();
  return json(r.status, r.body);
};
const logOriginal = console.log;
const token = require("../lib/token");
const rota = require("../api/renovar-token");

async function chamar() {
  const res = { status(c) { this.c = c; return this; }, json(b) { this.b = b; return this; }, end() { return this; } };
  await rota({ method: "GET" }, res);
  return res;
}

test.beforeEach(() => {
  banco = new Map(); urls = []; redisFora = false; logs = [];
  respostaMeta = () => ({ status: 200, body: { access_token: "token-novo", token_type: "bearer", expires_in: 5184000 } });
  token.limparCache();
  console.log = (...a) => logs.push(a.join(" "));
});
test.afterEach(() => { console.log = logOriginal; });

test("renova e passa a usar o token novo, sem guardar em claro", async () => {
  const res = await chamar();
  assert.strictEqual(res.c, 200);
  assert.strictEqual(res.b.renovado, true);
  assert.ok(res.b.dias_restantes >= 59);
  assert.ok(urls[0].includes("grant_type=ig_refresh_token") && urls[0].includes("token-da-variavel"));
  assert.ok(!banco.get("ig:token").includes("token-novo"));
  token.limparCache();
  assert.strictEqual(await token.tokenAtual(), "token-novo");
});

test("segunda chamada na semana não renova de novo", async () => {
  await chamar();
  const res = await chamar();
  assert.strictEqual(urls.length, 1);
  assert.strictEqual(res.b.renovado, false);
  assert.strictEqual(res.c, 200);
});

test("falha mantém o token, responde erro e não expõe o token", async () => {
  respostaMeta = () => ({ status: 400, body: { error: { code: 190, message: "invalido" } } });
  const res = await chamar();
  assert.strictEqual(res.c, 500);
  assert.strictEqual(res.b.erro, "190");
  assert.ok(!JSON.stringify(res.b).includes("token-da-variavel"));
  assert.ok(!logs.join(" ").includes("token-da-variavel"));
  assert.strictEqual(await token.tokenAtual(), "token-da-variavel");
  const repetida = await chamar();
  assert.strictEqual(urls.length, 1);
  assert.strictEqual(repetida.c, 500);
});

test("sem Redis usa a variável e a rota responde erro", async () => {
  redisFora = true;
  assert.strictEqual(await token.tokenAtual(), "token-da-variavel");
  const res = await chamar();
  assert.strictEqual(res.c, 500);
  assert.strictEqual(urls.length, 0);
});

test("cifra inválida cai na variável", async () => {
  banco.set("ig:token", "lixo.lixo.lixo");
  assert.strictEqual(await token.tokenAtual(), "token-da-variavel");
});

test("cifra e decifra", () => {
  assert.strictEqual(token.decifrar(token.cifrar("abc")), "abc");
});
