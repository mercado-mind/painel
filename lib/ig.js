// Funções comuns da automação do @kaue.fontana (Instagram API com Instagram Login).
// Variáveis no Vercel (nunca no código): IG_ACCESS_TOKEN, IG_APP_SECRET, VERIFY_TOKEN;
// para o convite de 30 min: COMUNIDADE_URL e as do QStash (QSTASH_TOKEN, QSTASH_URL, QSTASH_CURRENT_SIGNING_KEY, QSTASH_NEXT_SIGNING_KEY).
const crypto = require("crypto");
const travas = require("./travas");
const { tokenAtual } = require("./token");
const GRAPH = "https://graph.instagram.com/v23.0";
const BASE = "https://ig-automacao-kaue.vercel.app";

async function chamar(path, body) {
  const r = await fetch(`${GRAPH}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${await tokenAtual()}` },
    body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) console.log("erro_api", path, r.status, JSON.stringify(j).slice(0, 300));
  return { ok: r.ok, status: r.status, codigo: j.error && j.error.code };
}

// Só a resposta pública aceita zera o disjuntor: direct aceito com público bloqueado não pode esconder o bloqueio.
async function ig(path, body) {
  const r = await chamar(path, body);
  await (r.ok ? travas.registrarSucessoApi() : travas.registrarErroApi(r.status, r.codigo)).catch(() => {});
  return r.ok;
}

// Tenta cada formato em ordem (botão → texto) até o Instagram aceitar.
async function enviar(recipient, opcoes) {
  let r;
  for (const message of opcoes) {
    r = await chamar(`/me/messages`, { recipient, message });
    if (r.ok) return true;
    if (travas.ehBloqueio(r.status, r.codigo)) break;
  }
  // uma tentativa de envio conta um erro, mesmo com dois formatos
  await travas.registrarErroApi(r.status, r.codigo).catch(() => {});
  return false;
}

const botaoLink = (texto, titulo, url) => ({ attachment: { type: "template", payload: { template_type: "button", text: texto, buttons: [{ type: "web_url", url, title: titulo }] } } });
const botaoResposta = (texto, titulo, payload) => ({ attachment: { type: "template", payload: { template_type: "button", text: texto, buttons: [{ type: "postback", title: titulo, payload }] } } });

const botoesResposta = (texto, botoes) => ({ attachment: { type: "template", payload: { template_type: "button", text: texto, buttons: botoes.map(([title, payload]) => ({ type: "postback", title, payload })) } } });

async function lerCorpo(req) {
  const partes = [];
  for await (const p of req) partes.push(p);
  return Buffer.concat(partes);
}

const b64url = (buf) => Buffer.from(buf).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");

// Assinatura do QStash (JWT HS256 com o hash do corpo).
function qstashOk(raw, jwt, url) {
  if (!jwt) return false;
  const [h, p, s] = jwt.split(".");
  if (!s) return false;
  const chaves = [process.env.QSTASH_CURRENT_SIGNING_KEY, process.env.QSTASH_NEXT_SIGNING_KEY].filter(Boolean);
  const valida = chaves.some((k) => {
    const esperado = b64url(crypto.createHmac("sha256", k).update(`${h}.${p}`).digest());
    return esperado.length === s.length && crypto.timingSafeEqual(Buffer.from(esperado), Buffer.from(s));
  });
  if (!valida) return false;
  const c = JSON.parse(Buffer.from(p.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"));
  const agora = Math.floor(Date.now() / 1000);
  if (c.iss !== "Upstash" || (c.exp && agora > c.exp) || (c.nbf && agora < c.nbf - 5)) return false;
  if (url && c.sub && c.sub.replace(/\/$/, "") !== url.replace(/\/$/, "")) return false;
  return c.body.replace(/=+$/, "") === b64url(crypto.createHash("sha256").update(raw).digest());
}

// Agenda o convite da comunidade para 30 min depois (só se o QStash e o link estiverem configurados).
// 02/12: desligado por padrão. A comunidade é paga (R$ 47,90); quem pega material entra na trilha do WhatsApp, que vende
// e faz a ação gratuita de 48 h na hora certa. Para religar: CONVITE_LIGADO=1 no Vercel.
async function agendarConvite(igsid) {
  if (process.env.CONVITE_LIGADO !== "1") return false;
  if (!process.env.QSTASH_TOKEN || !process.env.COMUNIDADE_URL) return false;
  const destino = `${BASE}/api/convite`;
  const r = await fetch(`${(process.env.QSTASH_URL || "https://qstash.upstash.io").replace(/\/$/, "")}/v2/publish/${destino}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.QSTASH_TOKEN}`,
      "Content-Type": "application/json",
      "Upstash-Delay": "30m",
      "Upstash-Deduplication-Id": `convite-${igsid}-${new Date().toISOString().slice(0, 10)}`,
    },
    body: JSON.stringify({ igsid }),
  }).catch((e) => ({ ok: false, status: String(e) }));
  console.log("convite_agendado", r.ok ? "ok" : r.status);
  return r.ok;
}

module.exports = { GRAPH, BASE, ig, enviar, botaoLink, botaoResposta, botoesResposta, lerCorpo, qstashOk, agendarConvite };
