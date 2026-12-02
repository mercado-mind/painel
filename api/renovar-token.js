// Renova o token do Instagram. Chamada pelo agendamento semanal do Vercel (vercel.json) e lida pelo vigia das rotinas.
// Não devolve o token; a trava em lib/token.js limita a renovação mesmo com a rota aberta.
const { renovar, diasRestantes } = require("../lib/token");
const { redis } = require("../lib/travas");

module.exports = async (req, res) => {
  if (req.method !== "GET") return res.status(405).end();
  try {
    const r = await renovar();
    const erro = await redis("GET", "ig:token:erro");
    return res.status(r.ok && !erro ? 200 : 500).json({ ...r, erro: erro || undefined, dias_restantes: await diasRestantes() });
  } catch (e) {
    console.log("token_renovacao_erro", String(e.message));
    return res.status(500).json({ ok: false, erro: "redis" });
  }
};
