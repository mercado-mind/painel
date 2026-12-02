// Contadores da automação, sem dado pessoal. Exige Authorization: Bearer STATUS_TOKEN.
const crypto = require("crypto");
const { redis, dia } = require("../lib/travas");

const NOMES = ["comentario", "tipo_codigo", "tipo_so_emoji", "tipo_pedido_sem_codigo", "tipo_texto", "cadeia", "codigo_enviado", "codigo_falhou", "codigo_barrado", "geral_sombra", "geral_enviado", "geral_falhou", "geral_excluido", "silencio", "direct_disjuntor", "geral_disjuntor", "geral_parou", "geral_repetido", "geral_pessoa_24h", "geral_teto", "geral_sem_travas", "botao_vendo", "botao_ainda_nao", "fat_baixo", "fat_medio", "fat_alto", "botao_vendo_falhou", "botao_ainda_nao_falhou", "fat_baixo_falhou", "fat_medio_falhou", "fat_alto_falhou", "pediu_parar", "lead_recebido", "lead_barrado"];

function autorizado(header) {
  const token = process.env.STATUS_TOKEN;
  if (!token || !header) return false;
  const a = crypto.createHash("sha256").update(header).digest();
  const b = crypto.createHash("sha256").update(`Bearer ${token}`).digest();
  return crypto.timingSafeEqual(a, b);
}

module.exports = async (req, res) => {
  if (!autorizado(req.headers.authorization)) return res.status(403).send("forbidden");
  const dias = {};
  for (let i = 0; i < 14; i++) {
    const d = dia(new Date(Date.now() - i * 86400000));
    const valores = await redis("MGET", ...NOMES.map((n) => `c:${d}:${n}`));
    const linha = {};
    NOMES.forEach((n, j) => { if (valores[j]) linha[n] = Number(valores[j]); });
    if (Object.keys(linha).length) dias[d] = linha;
  }
  return res.status(200).json({
    modo: (process.env.IG_DESLIGADO || "").trim() === "1" ? "desligado" : process.env.MODO_TODOS === "ativo" ? "ativo" : "sombra",
    crm_configurado: Boolean(process.env.CRM_WEBHOOK_URL),
    erros_seguidos: Number((await redis("GET", "erros")) || 0),
    ultimo_erro: await redis("GET", "erros:ultimo"),
    dias,
  });
};
