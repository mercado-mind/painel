import { Router } from "express";
import { supabase } from "../config/supabase";
import { getSdrRoundQueue } from "../queues/comercialQueue";
import { parseWebhook, secretOk, sdrInstance } from "../services/sdrEvolution";

/**
 * Webhook do Evolution para a IA de atendimento (instância SDR_EVO_INSTANCE).
 * Sem login: protegido pelo segredo na URL (?t=...), derivado da chave do Evolution.
 * Só grava a mensagem e enfileira a resposta; quem conversa com a IA e envia é o worker.
 */
const router = Router();

router.post("/sdr", async (req, res) => {
  if (!secretOk(req.query.t ?? req.headers["x-evo-token"])) return res.status(401).json({ error: "Não autorizado." });
  const inst = sdrInstance();
  const msgs = parseWebhook(req.body).filter((m) => !inst || m.instance === inst);
  if (!msgs.length) return res.json({ ok: true, ignored: true });
  try {
    // ignoreDuplicates: o eco da mensagem que a própria IA mandou já foi gravado com source "ia" e não pode virar "whatsapp".
    const { error } = await supabase.from("sdr_wa_messages").upsert(
      msgs.map((m) => ({ id: m.id, instance: m.instance, phone_key: m.phone_key, phone: m.phone, from_me: m.from_me, source: "whatsapp", body: m.body, at: m.at, push_name: m.from_me ? null : m.push_name })),
      { onConflict: "id", ignoreDuplicates: true },
    );
    if (error) throw error;
  } catch { return res.status(503).json({ error: "Não foi possível gravar." }); }
  try {
    const q = getSdrRoundQueue(), bucket = Math.floor(Date.now() / 15_000);
    // Espera 8 s: o lead costuma mandar em várias mensagens seguidas; a IA responde uma vez, com tudo.
    for (const pk of new Set(msgs.filter((m) => !m.from_me).map((m) => m.phone_key))) {
      await q.add("sdr-evo", { phoneKey: pk }, { jobId: `evo-${pk}-${bucket}`, delay: 8_000, attempts: 1, removeOnComplete: 50, removeOnFail: 50 });
    }
  } catch { /* a mensagem ficou gravada; a próxima mensagem do lead dispara de novo */ }
  return res.json({ ok: true });
});

export default router;
