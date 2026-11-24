import { Router } from "express";
import { timingSafeEqual } from "crypto";
import { getSdrRoundQueue } from "../queues/comercialQueue";

/**
 * Aviso em tempo real do DataCrazy para a Operação SDR (um bloco "HTTP" nos fluxos do DataCrazy chama este endereço).
 * Sem login de usuário: protegido por um segredo (SDR_WEBHOOK_TOKEN) no cabeçalho x-sdr-token ou em ?token=.
 * Só enfileira uma rodada leve (no máximo uma a cada 20 s): o worker relê as conversas que mudaram e a IA responde.
 */
const router = Router();
const same = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };

router.post("/sdr", async (req, res) => {
    const secret = process.env.SDR_WEBHOOK_TOKEN?.trim();
    if (!secret) return res.status(503).json({ error: "Webhook desligado." });
    const sent = String(req.headers["x-sdr-token"] || req.query.token || "");
    if (!sent || !same(sent, secret)) return res.status(401).json({ error: "Não autorizado." });
    try {
        // 24/11: o DataCrazy avisa que chegou mensagem; o worker relê só as conversas que mudaram e a IA responde.
        // Uma rodada por janela de 20 s, com 15 s de espera (o lead costuma mandar várias mensagens seguidas).
        const q = getSdrRoundQueue(), bucket = Math.floor(Date.now() / 20_000);
        await q.add("sdr-hook", {}, { jobId: `hook-${bucket}`, delay: 15_000, attempts: 1, removeOnComplete: 50, removeOnFail: 50 });
        return res.status(202).json({ ok: true });
    } catch { return res.status(503).json({ error: "Fila indisponível." }); }
});

export default router;
