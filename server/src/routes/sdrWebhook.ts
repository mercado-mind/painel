import { Router } from "express";
import { timingSafeEqual } from "crypto";
import { getSdrRoundQueue } from "../queues/comercialQueue";

/**
 * Aviso em tempo real do DataCrazy para a Operação SDR (um bloco "HTTP" nos fluxos do DataCrazy chama este endereço).
 * Sem login de usuário: protegido por um segredo (SDR_WEBHOOK_TOKEN) no cabeçalho x-sdr-token ou em ?token=.
 * Só enfileira leituras: o worker busca o lead no DataCrazy e a tela do Henrique atualiza sozinha em poucos segundos.
 */
const router = Router();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const same = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };

router.post("/sdr", async (req, res) => {
    const secret = process.env.SDR_WEBHOOK_TOKEN?.trim();
    if (!secret) return res.status(503).json({ error: "Webhook desligado." });
    const sent = String(req.headers["x-sdr-token"] || req.query.token || "");
    if (!sent || !same(sent, secret)) return res.status(401).json({ error: "Não autorizado." });
    const leadId = String(req.body?.leadId || req.body?.lead?.id || req.query.leadId || "");
    try {
        const q = getSdrRoundQueue(), bucket = Math.floor(Date.now() / 10_000);
        await q.add("sdr-novos", {}, { jobId: `novos-hook-${bucket}`, attempts: 1, removeOnComplete: 20, removeOnFail: 20 });
        if (UUID.test(leadId)) await q.add("sdr-ficha", { leadId }, { jobId: `ficha-hook-${leadId}-${bucket}`, attempts: 1, removeOnComplete: 50, removeOnFail: 50 });
        return res.status(202).json({ ok: true });
    } catch { return res.status(503).json({ error: "Fila indisponível." }); }
});

export default router;
