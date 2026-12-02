// Travas da resposta a todo comentário: guardam só contadores e hashes (nunca texto nem usuário em claro).
// Redis REST do Upstash; variáveis KV_REST_API_URL/KV_REST_API_TOKEN (integração do Vercel) ou UPSTASH_REDIS_REST_URL/_TOKEN.
const crypto = require("crypto");

const TTL_COMENTARIO = 8 * 24 * 3600; // a resposta privada vale 7 dias
const TTL_DIA = 24 * 3600;
const TTL_CONTADOR = 40 * 24 * 3600;

async function redis(...cmd) {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) throw new Error("redis_sem_config");
  const r = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(cmd),
    signal: AbortSignal.timeout(3000),
  });
  const j = await r.json();
  if (!r.ok || j.error) throw new Error(`redis_${r.status}`);
  return j.result;
}

// Sal fixo de propósito: trocar um segredo do app não pode apagar quem pediu para parar.
const hash = (v) => crypto.createHash("sha256").update(`ig-automacao-kaue:${v}`).digest("hex").slice(0, 32);
const num = (nome, padrao) => { const n = Number(process.env[nome]); return Number.isFinite(n) && n > 0 ? n : padrao; };
const dia = (d = new Date()) => d.toISOString().slice(0, 10);
const hora = () => new Date().toISOString().slice(0, 13);

// Grava a chave só se ela ainda não existir: true = primeira vez.
const reservar = async (chave, ttl) => (await redis("SET", chave, "1", "NX", "EX", ttl)) === "OK";

async function dentroDoTeto(chave, limite, ttl) {
  const n = await redis("INCR", chave);
  if (n === 1) await redis("EXPIRE", chave, ttl);
  return n <= limite;
}

// Medição: nunca derruba o fluxo.
async function contar(nome) {
  try {
    const chave = `c:${dia()}:${nome}`;
    if ((await redis("INCR", chave)) === 1) await redis("EXPIRE", chave, TTL_CONTADOR);
  } catch (e) { console.log("contador_falhou", nome, String(e.message)); }
}

const primeiraVezComentario = (id) => reservar(`comentario:${hash(id)}`, TTL_COMENTARIO);
const primeiroEvento = (id) => reservar(`evento:${hash(id)}`, TTL_DIA);

// Pessoa recebe no máximo 1 resposta geral em 24 h; o código de material não entra nessa conta.
const primeiraVezPessoa = (id) => reservar(`pessoa:${hash(id)}`, TTL_DIA);
const liberarPessoa = (id) => redis("DEL", `pessoa:${hash(id)}`);

const tetoGeralHora = () => dentroDoTeto(`teto:geral:${hora()}`, num("TETO_GERAL_HORA", 20), 7200);
const tetoPostHora = (media) => dentroDoTeto(`teto:post:${media}:${hora()}`, num("TETO_POST_HORA", 10), 7200);
const tetoMaterialHora = () => dentroDoTeto(`teto:material:${hora()}`, num("TETO_MATERIAL_HORA", 300), 7200);

// Pedido para parar: sem validade.
const suprimir = (id) => redis("SET", `parou:${hash(id)}`, "1");
const suprimido = async (id) => (await redis("GET", `parou:${hash(id)}`)) === "1";

// Disjuntor: 3 erros seguidos de bloqueio ou limite param os envios por 1 h.
// Códigos 10 e 200 ficam de fora: também aparecem em erro de um destinatário só (ex.: fora da janela).
const CODIGOS_BLOQUEIO = new Set([4, 17, 32, 190, 368, 613, 80002]);
const ehBloqueio = (status, codigo) => status === 429 || CODIGOS_BLOQUEIO.has(codigo);
async function registrarErroApi(status, codigo) {
  if (!ehBloqueio(status, codigo)) return;
  const n = await redis("INCR", "erros");
  await redis("EXPIRE", "erros", 3600);
  await redis("SET", "erros:ultimo", String(codigo || status), "EX", TTL_DIA);
  console.log("erro_bloqueio", codigo || status, n);
}
const registrarSucessoApi = () => redis("DEL", "erros");
const disjuntorAberto = async () => Number((await redis("GET", "erros")) || 0) >= 3;

// Evita a mesma frase pública duas vezes seguidas.
async function escolherFrase(lista, grupo) {
  let ultima = null;
  try { ultima = await redis("GET", `frase:${grupo}`); } catch { /* sem Redis, sorteia */ }
  const opcoes = lista.length > 1 ? lista.filter((f) => f !== ultima) : lista;
  const frase = opcoes[Math.floor(Math.random() * opcoes.length)];
  try { await redis("SET", `frase:${grupo}`, frase, "EX", TTL_DIA); } catch { /* sem Redis, segue */ }
  return frase;
}

module.exports = {
  redis, dia, contar, primeiraVezComentario, primeiroEvento, primeiraVezPessoa, liberarPessoa,
  tetoGeralHora, tetoPostHora, tetoMaterialHora, dentroDoTeto, suprimir, suprimido,
  ehBloqueio, registrarErroApi, registrarSucessoApi, disjuntorAberto, escolherFrase, hash,
};
