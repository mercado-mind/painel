// Convite da comunidade, 30 min depois da entrega do material. Quem chama é o QStash (assinatura conferida).
const { BASE, enviar, botaoLink, lerCorpo, qstashOk } = require("../lib/ig");
const { suprimido, disjuntorAberto } = require("../lib/travas");

module.exports = async (req, res) => {
  if (req.method !== "POST") return res.status(405).end();
  const raw = await lerCorpo(req);
  if (!qstashOk(raw, req.headers["upstash-signature"], `${BASE}/api/convite`)) return res.status(401).send("assinatura");
  let igsid = "";
  try { igsid = String(JSON.parse(raw.toString("utf8")).igsid || ""); } catch {}
  const link = process.env.COMUNIDADE_URL;
  if (!/^\d+$/.test(igsid) || !link || (process.env.IG_DESLIGADO || "").trim() === "1") return res.status(200).send("ignorado");
  // quem pediu para parar não recebe convite; sem Redis ou com disjuntor aberto, na dúvida não envia
  const barrado = await Promise.all([suprimido(igsid), disjuntorAberto()]).then((r) => r.some(Boolean)).catch((e) => { console.log("convite_sem_travas", String(e.message)); return true; });
  if (barrado) return res.status(200).send("ignorado");
  const texto = "Provavelmente você já pegou o seu material 😉 Vim te fazer um convite: a nossa comunidade de vendedores do Mercado Livre é 100% gratuita. Entra lá 👇";
  const ok = await enviar({ id: igsid }, [botaoLink(texto, "Entrar na comunidade", link), { text: `${texto}\n${link}` }]);
  console.log("convite", ok ? "ok" : "falhou");
  // 200 mesmo com falha (ex.: janela de 24 h fechada) para o QStash não repetir
  return res.status(200).send(ok ? "ok" : "falhou");
};
module.exports.config = { api: { bodyParser: false } };
