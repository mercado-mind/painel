// Lead do formulário curto (página /<material>) → mesmo CRM do quiz (DataCrazy), com a origem marcada.
const crypto = require("crypto");
const travas = require("../lib/travas");
const MATERIAIS = [...Object.keys(require("../materiais.json")).map((k) => k.toLowerCase()), "diagnostico"];

const PAINEL = "https://painel.mercadomind.com.br/api/comercial-webhook/ig/whatsapp";
async function temWhatsapp(telefone) {
  try {
    const r = await fetch(PAINEL, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ telefone }), signal: AbortSignal.timeout(4000) });
    if (!r.ok) return null;
    const j = await r.json();
    return typeof j.existe === "boolean" ? j.existe : null;
  } catch { return null; }
}

module.exports = async (req, res) => {
  if (req.method !== "POST") return res.status(405).end();
  const b = req.body || {};
  // campo invisível: só robô preenche. Responde ok para não ensinar o robô.
  if (b.site) { await travas.contar("lead_barrado"); return res.status(200).json({ ok: true }); }
  const nome = String(b.nome || "").trim().slice(0, 120);
  const telefone = String(b.telefone || "").replace(/[^\d+]/g, "").slice(0, 16);
  const material = MATERIAIS.includes(b.material) ? b.material : "geral";
  if (nome.length < 2 || !/^\+55\d{10,11}$/.test(telefone)) return res.status(400).json({ ok: false });
  // 02/12: confere no painel se o número tem WhatsApp (metade dos leads chegava com número errado).
  // Se o painel não responder em 4 s, o lead passa: o material nunca deixa de abrir por causa disso.
  {
    const existe = await temWhatsapp(telefone);
    if (existe === false) { await travas.contar("lead_sem_whatsapp").catch(() => {}); return res.status(400).json({ ok: false, motivo: "sem_whatsapp" }); }
  }
  // teto por endereço; se o Redis cair, o lead passa (o material nunca deixa de abrir)
  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
  try {
    if (!(await travas.dentroDoTeto(`teto:lead:${travas.hash(ip)}`, Number(process.env.TETO_LEAD_HORA) || 10, 3600))) {
      await travas.contar("lead_barrado");
      return res.status(200).json({ ok: true });
    }
  } catch (e) { console.log("travas_indisponiveis", String(e.message)); }
  const payload = {
    name: nome,
    phone: telefone,
    salesChannel: b.vende === "Sim" ? "Sim" : "Não",
    totalMonthlyRevenue: String(b.faturamento || "").slice(0, 60),
    // marcação de origem: separa estes leads dos que vêm do tráfego e da bio (quiz)
    source: `instagram-kaue-material-${material}`,
    origem: `Instagram @kaue.fontana — material ${material.toUpperCase()} (comentário → direct)`,
    canal: "Instagram orgânico",
    tags: ["instagram", "kaue.fontana", `material-${material}`],
    utm_source: "instagram",
    utm_medium: "direct",
    utm_campaign: `material-${material}`,
    material: material.toUpperCase(),
    submittedAt: new Date().toISOString(),
    submissionId: crypto.randomUUID(),
  };
  if (!process.env.CRM_WEBHOOK_URL) console.log("lead", material, "crm_sem_config");
  try {
    const r = await fetch(process.env.CRM_WEBHOOK_URL, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload), signal: AbortSignal.timeout(10000) });
    console.log("lead", material, r.ok ? "crm_ok" : `crm_${r.status}`);
  } catch (e) {
    console.log("lead", material, "crm_falhou", String(e).slice(0, 120));
  }
  await travas.contar("lead_recebido");
  // o material é liberado mesmo se o CRM falhar; a falha fica no log
  return res.status(200).json({ ok: true });
};
