import { Router } from "express";
import { supabase } from "../config/supabase";
import { getSdrRoundQueue } from "../queues/comercialQueue";
import { readCfg } from "../services/comercialData";
import { phoneKey } from "../services/comercialSync";
import { SDR_IA_CFG_KEY, IA_CFG_PADRAO, cleanIaCfg, type IaCfg } from "../services/sdrIa";
import { parseWebhook, secretOk, sdrInstance, recebidasSemTelefone, enviarTexto, alertaNumero, alertaInstance } from "../services/sdrEvolution";
import { comandoDoAlerta, doNumeroDoAlerta, idsDeAlertas, leadPeloNome } from "../services/sdrAlerta";

/**
 * Webhook do Evolution para a IA de atendimento (instância SDR_EVO_INSTANCE).
 * Sem login: protegido pelo segredo (cabeçalho x-evo-token ou ?t=), derivado da chave do Evolution.
 * Só grava a mensagem e enfileira a resposta; quem conversa com a IA e envia é o worker.
 * Privacidade: só guarda conversa de quem é lead no CRM ou de um telefone de teste (os demais contatos do número ficam de fora).
 */
const router = Router();

router.post("/sdr", async (req, res) => {
  if (!secretOk(req.headers["x-evo-token"] ?? req.query.t)) return res.status(401).json({ error: "Não autorizado." });
  const inst = sdrInstance();
  let msgs = parseWebhook(req.body).filter((m) => !inst || m.instance === inst);
  // Lead que escreveu de uma conta que o WhatsApp só identifica pelo "lid" (sem telefone): a IA não consegue responder,
  // então avisa o Kaue na hora para ele responder pelo celular (antes a mensagem sumia calada).
  for (const x of recebidasSemTelefone(req.body).filter((m) => !inst || m.instance === inst)) {
    const n = alertaNumero(), ai = alertaInstance();
    if (n && ai) await enviarTexto(ai, n, `📩 *Mensagem sem telefone* de *${x.nome || "contato"}* no número do atendimento:\n"${x.texto}"\nO WhatsApp não mandou o telefone dessa conta, então a IA não consegue responder. Responda pelo celular do atendimento.`).catch(() => undefined);
    console.log("[SDR-EVO] mensagem só com lid (sem telefone): alerta ao Kaue", x.nome || "", x.lid);
  }
  // Sua resposta ao alerta de ligação (marcando a mensagem, com o código ou começando com falei/não atendeu): vira comando, não conversa com a IA.
  const seus = msgs.filter(doNumeroDoAlerta);
  if (seus.length) {
    const alertas = await idsDeAlertas().catch(() => new Set<string>());
    const comandos: typeof seus = [];
    for (const m of seus) {
      const c = comandoDoAlerta(m.body, !!m.quoted && alertas.has(m.quoted));
      // Por nome, só vira comando se o nome bate com UM alerta recente; senão segue para a IA como conversa normal.
      if (c && (c.codigo || (m.quoted && alertas.has(m.quoted)) || (c.nome && await leadPeloNome(c.nome).catch(() => null)))) comandos.push(m);
    }
    if (comandos.length) {
      try { const q = getSdrRoundQueue(); for (const m of comandos) await q.add("sdr-alerta-resposta", { body: m.body, quoted: m.quoted || null }, { jobId: `alerta-resp-${m.id}`, attempts: 2, removeOnComplete: 50, removeOnFail: 50 }); } catch { /* sem fila: ignora */ }
      msgs = msgs.filter((m) => !comandos.includes(m));
    }
    // Modo operador: a última coisa que ele recebeu foi um alerta de lead → o que ele escreve é conversa de dono, não de lead.
    const resto = seus.filter((m) => !comandos.includes(m) && String(m.body || "").trim());
    if (resto.length && await import("../services/sdrOperador").then((o) => o.modoOperador()).catch(() => false)) {
      try { const q = getSdrRoundQueue(); await q.add("sdr-operador", { body: resto.map((m) => m.body).join("\n"), itens: resto.map((m) => ({ id: m.id, body: m.body })) }, { jobId: `operador-${resto[resto.length - 1].id}`, attempts: 1, removeOnComplete: 50, removeOnFail: 50 }); } catch { /* sem fila: ignora */ }
      msgs = msgs.filter((m) => !resto.includes(m));
    }
  }
  if (!msgs.length) return res.json({ ok: true, ignored: true });
  let guardar = msgs;
  const leadDe = new Map<string, string>();
  try {
    const pks = [...new Set(msgs.map((m) => m.phone_key))];
    const { data: leads } = await supabase.from("crm_leads").select("id, phone_key, created_at").in("phone_key", pks).order("created_at", { ascending: false });
    for (const l of (leads || []) as any[]) if (!leadDe.has(l.phone_key)) leadDe.set(l.phone_key, String(l.id));
    const cfg = cleanIaCfg(await readCfg<IaCfg>(SDR_IA_CFG_KEY, IA_CFG_PADRAO));
    const testes = new Set(cfg.telefonesTeste.map((t) => phoneKey(t)).filter(Boolean) as string[]);
    guardar = msgs.filter((m) => leadDe.has(m.phone_key) || testes.has(m.phone_key));
    // Telefone que ainda não está no espelho (lead de hoje: o espelho atualiza às 06:30): o worker confere no DataCrazy
    // e só guarda se for lead. A mensagem fica só na fila (memória), não no banco.
    const desconhecidas = msgs.filter((m) => !m.from_me && !guardar.includes(m));
    if (desconhecidas.length) { const q = getSdrRoundQueue(); for (const m of desconhecidas) await q.add("sdr-evo-novo", { msg: m }, { jobId: `evo-novo-${m.id}`, delay: 30_000, attempts: 4, backoff: { type: "fixed", delay: 100_000 }, removeOnComplete: true, removeOnFail: 50 }).catch(() => undefined); }
    if (!guardar.length) return res.json({ ok: true });
    // ignoreDuplicates: o eco da mensagem que a própria IA mandou já foi gravado com source "ia" e não pode virar "whatsapp".
    const { error } = await supabase.from("sdr_wa_messages").upsert(
      guardar.map((m) => ({ id: m.id, instance: m.instance, phone_key: m.phone_key, phone: m.phone, lead_id: leadDe.get(m.phone_key) ?? null, from_me: m.from_me, source: "whatsapp", body: m.body, at: m.at, push_name: m.from_me ? null : m.push_name })),
      { onConflict: "id", ignoreDuplicates: true },
    );
    if (error) throw error;
  } catch { return res.status(503).json({ error: "Não foi possível gravar." }); }
  try {
    const q = getSdrRoundQueue();
    // Um aviso por mensagem do lead, 12 s depois. Quando roda, só responde se aquela ainda é a última mensagem dele:
    // assim quem manda várias seguidas recebe UMA resposta, 12 s depois da última.
    for (const m of guardar.filter((x) => !x.from_me)) {
      await q.add("sdr-evo", { phoneKey: m.phone_key, msgId: m.id }, { jobId: `evo-${m.id}`, delay: 6_000, attempts: 1, removeOnComplete: 200, removeOnFail: 200 });
    }
  } catch { /* a mensagem ficou gravada; a rotina de 15 min pega o que ficar sem resposta */ }
  return res.json({ ok: true });
});

export default router;
