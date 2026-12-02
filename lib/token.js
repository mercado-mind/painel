// Token do Instagram: vale 60 dias e a renovação devolve um novo. A variável do Vercel não pode ser reescrita daqui,
// então o token renovado fica no Redis, cifrado com o IG_APP_SECRET. Sem Redis ou sem cifra válida, vale o IG_ACCESS_TOKEN.
const crypto = require("crypto");
const { redis } = require("./travas");

const URL_RENOVAR = "https://graph.instagram.com/refresh_access_token";
const TRAVA_FALHA = 3600; // nova tentativa em 1 h
const TRAVA_SUCESSO = 7 * 24 * 3600; // renova no máximo 1 vez por semana
const CACHE_MS = 10 * 60 * 1000;
let cache = { valor: null, ate: 0 };

const tokenDaVariavel = () => (process.env.IG_ACCESS_TOKEN || "").trim().replace(/^["']|["']$/g, "");
const chave = () => crypto.createHash("sha256").update(process.env.IG_APP_SECRET || "").digest();

function cifrar(texto) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", chave(), iv);
  const corpo = Buffer.concat([c.update(texto, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), corpo].map((b) => b.toString("base64")).join(".");
}
function decifrar(guardado) {
  const [iv, tag, corpo] = guardado.split(".").map((p) => Buffer.from(p, "base64"));
  const d = crypto.createDecipheriv("aes-256-gcm", chave(), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(corpo), d.final()]).toString("utf8");
}

async function tokenAtual() {
  if (cache.valor && Date.now() < cache.ate) return cache.valor;
  try {
    const guardado = await redis("GET", "ig:token");
    if (guardado) {
      cache = { valor: decifrar(guardado), ate: Date.now() + CACHE_MS };
      return cache.valor;
    }
  } catch (e) { console.log("token_do_redis_indisponivel", String(e.message)); }
  return tokenDaVariavel();
}

async function diasRestantes() {
  const expira = Number(await redis("GET", "ig:token:expira"));
  return expira ? Math.floor((expira - Date.now()) / 86400000) : null;
}

// Qualquer um pode chamar a rota, por isso a trava: no máximo 1 renovação por semana e 1 tentativa por hora depois de falha.
async function renovar() {
  if ((await redis("SET", "ig:token:trava", "1", "NX", "EX", TRAVA_FALHA)) !== "OK") return { ok: true, renovado: false };
  const url = `${URL_RENOVAR}?grant_type=ig_refresh_token&access_token=${encodeURIComponent(await tokenAtual())}`;
  const r = await fetch(url, { signal: AbortSignal.timeout(10000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token || !j.expires_in) {
    // nunca registrar a URL nem a resposta inteira: a URL leva o token
    const codigo = (j.error && j.error.code) || r.status;
    console.log("token_renovacao_falhou", codigo);
    await redis("SET", "ig:token:erro", String(codigo), "EX", 30 * 24 * 3600);
    return { ok: false, renovado: false, erro: codigo };
  }
  await redis("SET", "ig:token", cifrar(j.access_token));
  await redis("SET", "ig:token:expira", String(Date.now() + j.expires_in * 1000));
  await redis("SET", "ig:token:trava", "1", "EX", TRAVA_SUCESSO);
  await redis("DEL", "ig:token:erro");
  cache = { valor: j.access_token, ate: Date.now() + CACHE_MS };
  console.log("token_renovado", j.expires_in);
  return { ok: true, renovado: true };
}

const limparCache = () => { cache = { valor: null, ate: 0 }; };

module.exports = { tokenAtual, renovar, diasRestantes, cifrar, decifrar, limparCache };
