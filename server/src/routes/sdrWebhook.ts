import { Router } from "express";
import { timingSafeEqual } from "crypto";
import { getSdrRoundQueue } from "../queues/comercialQueue";

/**
 * Aviso em tempo real do DataCrazy para a Operação SDR (um bloco "HTTP" nos fluxos do DataCrazy chama este endereço).
 * Sem login de usuário: protegido por um segredo (SDR_WEBHOOK_TOKEN) no cabeçalho x-sdr-token ou em ?token=.
 * Só enfileira uma rodada leve (no máximo uma a cada 20 s): o worker relê as conversas que mudaram e a IA responde.
 */
const router = Router();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const same = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };

/**
 * 28/11: variáveis do template da trilha ({{1}} a {{3}}), lidas pelo fluxo "Trilhas · templates" do DataCrazy logo antes
 * de enviar. Sem segredo de propósito (o bloco HTTP do fluxo não carrega o token): só responde a um id de lead (UUID)
 * com passo pedido nos últimos 7 dias, e só devolve o primeiro nome, prazo, tema e hora da aula.
 */
router.post("/sdr/vars", async (req, res) => {
    const leadId = String(req.body?.leadId || "");
    if (!UUID.test(leadId)) return res.status(400).json({ error: "leadId inválido." });
    try {
        const { varsDoLead } = await import("../services/sdrTrilhasRunner");
        return res.json(await varsDoLead(leadId));
    } catch { return res.status(503).json({ error: "Indisponível." }); }
});

/**
 * 02/12: formulário do Instagram (ig-automacao-kaue) pergunta se o número tem WhatsApp antes de liberar o material.
 * Sem segredo (a página é pública); só devolve sim/não e tem teto por endereço e no total, para não virar consulta em massa.
 */
const tetoWa = new Map<string, { n: number; ate: number }>();
const dentroDoTetoWa = (chave: string, max: number) => {
    const agora = Date.now(), x = tetoWa.get(chave);
    if (!x || x.ate < agora) { tetoWa.set(chave, { n: 1, ate: agora + 3600_000 }); return true; }
    x.n++; return x.n <= max;
};
router.post("/ig/whatsapp", async (req, res) => {
    const tel = String(req.body?.telefone || "").replace(/\D/g, "");
    if (!/^(55)?\d{10,11}$/.test(tel)) return res.status(400).json({ existe: false });
    const ip = String(req.headers["x-forwarded-for"] || req.ip || "").split(",")[0].trim();
    if (!dentroDoTetoWa(`ip:${ip}`, 120) || !dentroDoTetoWa("total", 300)) return res.json({ existe: null });
    try {
        const { temWhatsapp, sdrInstance } = await import("../services/sdrEvolution");
        const inst = sdrInstance();
        return res.json({ existe: inst ? await temWhatsapp(inst, tel) : null });
    } catch { return res.json({ existe: null }); }
});

router.post("/sdr", async (req, res) => {
    const secret = process.env.SDR_WEBHOOK_TOKEN?.trim();
    if (!secret) return res.status(503).json({ error: "Webhook desligado." });
    const sent = String(req.headers["x-sdr-token"] || req.query.token || "");
    if (!sent || !same(sent, secret)) return res.status(401).json({ error: "Não autorizado." });
    try {
        // 24/11: o DataCrazy avisa que chegou mensagem; o worker relê só as conversas que mudaram e a IA responde.
        // Uma rodada por janela de 20 s, com 15 s de espera (o lead costuma mandar várias mensagens seguidas).
        const q = getSdrRoundQueue(), bucket = Math.floor(Date.now() / 20_000);
        // 26/11: lead novo (bloco HTTP do fluxo de entrada, com ?evento=lead e o id do lead): alerta de ligação para o Kaue se fatura R$ 30 mil+.
        const evento = String(req.query.evento || req.body?.evento || ""), leadId = String(req.body?.leadId || req.body?.lead?.id || req.query.leadId || "");
        if (evento === "lead") {
            // Sem id válido (a variável do fluxo não foi preenchida pelo DataCrazy): varre os leads novos da última 1 h.
            // Responde 202 para o DataCrazy não repetir o aviso.
            if (!UUID.test(leadId)) {
                await q.add("sdr-alerta-varrer", {}, { jobId: `alerta-varrer-${Math.floor(Date.now() / 60_000)}`, delay: 20_000, attempts: 2, backoff: { type: "fixed", delay: 60_000 }, removeOnComplete: 50, removeOnFail: 50 });
                return res.status(202).json({ ok: true, varredura: true });
            }
            // Template na hora: se o quiz ainda não gravou o faturamento, tenta de novo a cada 4 s (até ~1 min; antes era a cada 30 s).
            // Janela de 10 min no id: as repetições do mesmo aviso (o DataCrazy reenvia) viram um job só, mas o mesmo lead
            // preenchendo o quiz de novo outro dia volta a gerar aviso (antes o id fixo travava para sempre).
            await q.add("sdr-alerta", { leadId }, { jobId: `alerta-${leadId}-${Math.floor(Date.now() / 600_000)}`, attempts: 15, backoff: { type: "fixed", delay: 4_000 }, removeOnComplete: 50, removeOnFail: 50 });
            return res.status(202).json({ ok: true });
        }
        await q.add("sdr-hook", {}, { jobId: `hook-${bucket}`, delay: 15_000, attempts: 1, removeOnComplete: 50, removeOnFail: 50 });
        return res.status(202).json({ ok: true });
    } catch { return res.status(503).json({ error: "Fila indisponível." }); }
});

export default router;
