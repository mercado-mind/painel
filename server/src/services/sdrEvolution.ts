/**
 * WhatsApp pelo Evolution para a IA de atendimento (26/11, decisão do Kaue).
 * - O DataCrazy fica só com os templates (1º contato, cadência, convites). Quem conversa com o lead que respondeu é a IA, por aqui.
 * - O Evolution NUNCA inicia conversa: só responde quem escreveu (regra de segurança do número).
 * - Também manda o alerta de ligação para o Kaue, pelo número do atendimento.
 * Configuração (variáveis de ambiente, sem segredo no código):
 *   EVOLUTION_API_URL, EVOLUTION_API_KEY  → servidor Evolution (projeto Railway "whatsapp-grupos")
 *   SDR_EVO_INSTANCE                      → instância do número que conversa com os leads
 *   SDR_ALERTA_NUMERO (e, opcional, SDR_ALERTA_INSTANCE; padrão: o próprio número do atendimento) → para quem vai o alerta de ligação
 * A chave nunca vai para log nem para resposta.
 */
import crypto from "crypto";
import { phoneKey } from "./comercialSync";

export type EvoCfg = { url: string; key: string };
export function evoCfg(env: NodeJS.ProcessEnv = process.env): EvoCfg | null {
  const url = (env.EVOLUTION_API_URL || "").trim().replace(/\/+$/, "");
  const key = (env.EVOLUTION_API_KEY || "").trim();
  return /^https?:\/\//.test(url) && key ? { url, key } : null;
}
export const sdrInstance = (env: NodeJS.ProcessEnv = process.env) => (env.SDR_EVO_INSTANCE || "").trim() || null;
/** De onde sai o alerta de ligação: o número do atendimento (decisão do Kaue, 26/11), salvo se SDR_ALERTA_INSTANCE disser outro. */
export const alertaInstance = (env: NodeJS.ProcessEnv = process.env) => (env.SDR_ALERTA_INSTANCE || "").trim() || sdrInstance(env) || "";
export const alertaNumero = (env: NodeJS.ProcessEnv = process.env) => (env.SDR_ALERTA_NUMERO || "").replace(/\D/g, "") || null;

/** Segredo do webhook: derivado da chave do Evolution (o painel e o servidor já têm), vai na URL cadastrada na instância (?t=...). */
export function webhookSecret(env: NodeJS.ProcessEnv = process.env): string | null {
  const own = (env.SDR_EVO_WEBHOOK_SECRET || "").trim();
  if (own) return own;
  const key = (env.EVOLUTION_API_KEY || "").trim();
  return key ? crypto.createHmac("sha256", key).update("sdr-evo-webhook-v1").digest("hex") : null;
}
export function secretOk(sent: unknown, env: NodeJS.ProcessEnv = process.env): boolean {
  const exp = webhookSecret(env);
  if (!exp) return false;
  const a = Buffer.from(String(sent || "")), b = Buffer.from(exp);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** Conteúdo real da mensagem: tira os envelopes (temporária, visualização única, editada, documento com legenda). */
export function conteudo(m: any): any {
  let msg = m?.message || {};
  for (let i = 0; i < 4; i++) {
    const dentro = msg.ephemeralMessage?.message || msg.viewOnceMessage?.message || msg.viewOnceMessageV2?.message || msg.viewOnceMessageV2Extension?.message
      || msg.documentWithCaptionMessage?.message;
    if (!dentro) break;
    msg = dentro;
  }
  return msg;
}
/** Reação, mensagem apagada ou editada (a edição corrige uma fala já respondida), voto de enquete e chaves de grupo: não acordam a IA. */
const NAO_E_FALA = ["reactionMessage", "protocolMessage", "editedMessage", "senderKeyDistributionMessage", "pollUpdateMessage", "keepInChatMessage", "pinInChatMessage", "encReactionMessage"];

/** Texto de uma mensagem do Evolution (mídia vira um marcador). "" = não é fala (ignorar). */
export function textoDe(m: any): string {
  const msg = conteudo(m);
  if (NAO_E_FALA.some((k) => msg[k])) return "";
  if (msg.conversation) return String(msg.conversation);
  if (msg.extendedTextMessage?.text) return String(msg.extendedTextMessage.text);
  if (msg.buttonsResponseMessage?.selectedDisplayText) return String(msg.buttonsResponseMessage.selectedDisplayText);
  if (msg.listResponseMessage?.title) return String(msg.listResponseMessage.title);
  if (msg.templateButtonReplyMessage?.selectedDisplayText) return String(msg.templateButtonReplyMessage.selectedDisplayText);
  if (msg.interactiveResponseMessage?.body?.text) return String(msg.interactiveResponseMessage.body.text);
  if (msg.imageMessage) return `[imagem] ${msg.imageMessage.caption || ""}`.trim();
  if (msg.videoMessage) return `[vídeo] ${msg.videoMessage.caption || ""}`.trim();
  if (msg.audioMessage) return "[áudio]";
  if (msg.documentMessage) return `[documento] ${msg.documentMessage.caption || msg.documentMessage.fileName || ""}`.trim();
  if (msg.stickerMessage) return "[figurinha]";
  if (msg.contactMessage || msg.contactsArrayMessage) return "[contato]";
  if (msg.locationMessage || msg.liveLocationMessage) return "[localização]";
  if (msg.templateMessage || msg.hydratedTemplate || msg.interactiveMessage || msg.buttonsMessage) return "[template]";
  return "";
}

export type EvoMsg = { id: string; instance: string; phone: string; phone_key: string; from_me: boolean; body: string; at: string; push_name: string | null; quoted?: string | null };
const PRIVADO = /@s\.whatsapp\.net$/;
const NAO_PRIVADO = /@(g\.us|broadcast|newsletter)$/;
const segundos = (v: any): number => { const n = Number(typeof v === "object" && v ? v.low ?? v.toString?.() : v); return Number.isFinite(n) ? n : NaN; };

/** Webhook "messages.upsert" → mensagens de conversa privada com texto (grupos, status, canais, reações e apagadas ficam de fora). */
export function parseWebhook(body: any): EvoMsg[] {
  const event = String(body?.event || "").toLowerCase().replace("_", ".");
  if (event !== "messages.upsert") return [];
  const instance = String(body?.instance || "").trim();
  if (!instance) return [];
  const items = Array.isArray(body?.data) ? body.data : body?.data ? [body.data] : [];
  const out: EvoMsg[] = [];
  for (const d of items) {
    const k = d?.key || {};
    // Grupo, status ou canal: fora, mesmo que venha o número de quem postou em outro campo.
    if (!k.id || NAO_PRIVADO.test(String(k.remoteJid || "")) || k.participant) continue;
    // Contas novas do WhatsApp mandam o "lid" no remoteJid; o telefone vem em remoteJidAlt/senderPn.
    const jid = [k.remoteJid, k.remoteJidAlt, k.senderPn].map((v) => String(v || "")).find((v) => PRIVADO.test(v));
    if (!jid) continue;
    const texto = textoDe(d);
    if (!texto) continue;
    const phone = jid.replace(/@.*/, "").replace(/\D/g, "");
    const pk = phoneKey(phone);
    if (!pk) continue;
    const ts = segundos(d?.messageTimestamp);
    const at = Number.isFinite(ts) && ts > 0 ? new Date(ts < 1e12 ? ts * 1000 : ts).toISOString() : new Date().toISOString();
    // Resposta marcando uma mensagem: o id da mensagem citada (usado na resposta ao alerta de ligação).
    const ctx = d?.contextInfo || d?.message?.extendedTextMessage?.contextInfo || d?.message?.ephemeralMessage?.message?.extendedTextMessage?.contextInfo || null;
    const quoted = ctx?.stanzaId ? String(ctx.stanzaId) : null;
    out.push({ id: String(k.id), instance, phone, phone_key: pk, from_me: k.fromMe === true, body: texto.slice(0, 2000), at, push_name: d?.pushName ? String(d.pushName).slice(0, 80) : null, quoted });
  }
  return out;
}

/** Mensagens recebidas que só vieram com o "lid" (sem o telefone): o sistema não consegue ligar a um lead e antes descartava calado. */
export function recebidasSemTelefone(body: any): { id: string; instance: string; lid: string; nome: string | null; texto: string }[] {
  const event = String(body?.event || "").toLowerCase().replace("_", ".");
  if (event !== "messages.upsert") return [];
  const instance = String(body?.instance || "").trim();
  const items = Array.isArray(body?.data) ? body.data : body?.data ? [body.data] : [];
  const out: { id: string; instance: string; lid: string; nome: string | null; texto: string }[] = [];
  for (const d of items) {
    const k = d?.key || {};
    if (!k.id || k.fromMe === true || k.participant || NAO_PRIVADO.test(String(k.remoteJid || ""))) continue;
    if ([k.remoteJid, k.remoteJidAlt, k.senderPn].some((v) => PRIVADO.test(String(v || "")))) continue;
    if (!/@lid$/i.test(String(k.remoteJid || ""))) continue;
    const texto = textoDe(d) || "[áudio, foto ou outro tipo de mensagem]";
    out.push({ id: String(k.id), instance, lid: String(k.remoteJid), nome: d?.pushName ? String(d.pushName).slice(0, 80) : null, texto: texto.slice(0, 300) });
  }
  return out;
}

/** Tempo de "digitando" proporcional ao tamanho da resposta (parece gente, sem rajada). */
export const digitando = (texto: string) => Math.min(9000, 1500 + Math.round(String(texto || "").length * 35));

/** Número no formato do Evolution: só dígitos, com 55 na frente. */
export function numeroEvo(raw: string): string {
  const d = String(raw || "").replace(/\D/g, "");
  return d.startsWith("55") && d.length >= 12 ? d : `55${d}`;
}

/** Envia texto por uma instância. Devolve o id da mensagem (para o eco do webhook não ser lido como "humano falou"). */
/** `incerto`: o pedido saiu mas não houve resposta (tempo esgotado/rede): a mensagem PODE ter sido enviada; não reenviar por outro canal. */
/** Mensagem a citar (responder marcando): id da mensagem do lead e o texto dela. */
export type Citacao = { id: string; texto: string };
export async function enviarTexto(instance: string, numero: string, texto: string, cfg = evoCfg(), fetcher: typeof fetch = fetch, delayMs?: number, citar?: Citacao | null): Promise<{ ok: boolean; id?: string; error?: string; incerto?: boolean }> {
  if (!cfg) return { ok: false, error: "Evolution não configurado (EVOLUTION_API_URL/EVOLUTION_API_KEY)." };
  const text = String(texto || "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim().slice(0, 4000);
  if (!text) return { ok: false, error: "Mensagem vazia." };
  try {
    const res = await fetcher(`${cfg.url}/message/sendText/${encodeURIComponent(instance)}`, {
      method: "POST", headers: { apikey: cfg.key, "Content-Type": "application/json" },
      body: JSON.stringify({ number: numeroEvo(numero), text, delay: delayMs ?? digitando(text),
        ...(citar?.id ? { quoted: { key: { id: citar.id, fromMe: false, remoteJid: `${numeroEvo(numero)}@s.whatsapp.net` }, message: { conversation: String(citar.texto || "").slice(0, 300) } } } : {}) }), signal: AbortSignal.timeout(40_000),
    });
    if (!res.ok) return { ok: false, error: `Evolution respondeu ${res.status}` };
    const j: any = await res.json().catch(() => ({}));
    return { ok: true, id: j?.key?.id ? String(j.key.id) : undefined };
  } catch (e: any) { return { ok: false, incerto: true, error: e?.name === "TimeoutError" ? "Evolution não respondeu a tempo" : "Falha de rede com o Evolution" }; }
}

/**
 * 02/12: o número tem WhatsApp? (formulário do Instagram). true/false quando o Evolution responde; null se não deu para saber.
 * Confere as duas formas do celular brasileiro (com e sem o 9 extra).
 */
export async function temWhatsapp(instance: string, numero: string, cfg = evoCfg(), fetcher: typeof fetch = fetch): Promise<boolean | null> {
  if (!cfg) return null;
  const d = String(numero || "").replace(/\D/g, "").replace(/^(?!55)(?=\d{10,11}$)/, "55");
  if (!/^55\d{10,11}$/.test(d)) return false;
  const variantes = d.length === 13 ? [d, d.slice(0, 4) + d.slice(5)] : [d, d.slice(0, 4) + "9" + d.slice(4)];
  try {
    const res = await fetcher(`${cfg.url}/chat/whatsappNumbers/${encodeURIComponent(instance)}`, {
      method: "POST", headers: { apikey: cfg.key, "Content-Type": "application/json" },
      body: JSON.stringify({ numbers: variantes }), signal: AbortSignal.timeout(3_500),
    });
    if (!res.ok) return null;
    const j: any = await res.json().catch(() => null);
    const lista: any[] = Array.isArray(j) ? j : Array.isArray(j?.numbers) ? j.numbers : [];
    if (!lista.length) return null;
    return lista.some((x) => x?.exists === true);
  } catch { return null; }
}

/** Mostra "digitando…" para o lead por `ms` (a IA confere se chegou mensagem nova antes de enviar). Falha aqui não impede o envio. */
export async function mostrarDigitando(instance: string, numero: string, ms: number, cfg = evoCfg(), fetcher: typeof fetch = fetch): Promise<void> {
  if (!cfg) return;
  try {
    await fetcher(`${cfg.url}/chat/sendPresence/${encodeURIComponent(instance)}`, {
      method: "POST", headers: { apikey: cfg.key, "Content-Type": "application/json" },
      body: JSON.stringify({ number: numeroEvo(numero), presence: "composing", delay: ms }), signal: AbortSignal.timeout(ms + 15_000),
    });
  } catch { /* sem "digitando", segue */ }
}

/** A instância está conectada? (para o plano B: se não estiver, a IA responde pelo DataCrazy). */
export async function instanciaConectada(instance: string, cfg = evoCfg(), fetcher: typeof fetch = fetch): Promise<boolean> {
  if (!cfg) return false;
  try {
    const res = await fetcher(`${cfg.url}/instance/connectionState/${encodeURIComponent(instance)}`, { headers: { apikey: cfg.key }, signal: AbortSignal.timeout(10_000) });
    if (!res.ok) return false;
    const j: any = await res.json().catch(() => ({}));
    return String(j?.instance?.state ?? j?.state ?? "") === "open";
  } catch { return false; }
}

/** Estado da instância do atendimento: "open" (conectada), "connecting", "close" ou "inexistente". */
export async function estadoInstancia(instance: string, cfg = evoCfg(), fetcher: typeof fetch = fetch): Promise<string> {
  if (!cfg) return "sem_configuracao";
  try {
    const res = await fetcher(`${cfg.url}/instance/connectionState/${encodeURIComponent(instance)}`, { headers: { apikey: cfg.key }, signal: AbortSignal.timeout(10_000) });
    if (res.status === 404) return "inexistente";
    if (!res.ok) return "erro";
    const j: any = await res.json().catch(() => ({}));
    return String(j?.instance?.state ?? j?.state ?? "erro");
  } catch { return "erro"; }
}

/**
 * Prepara a instância do atendimento e devolve o QR Code para o Kaue escanear (WhatsApp Business › Aparelhos conectados).
 * Cria a instância se não existir, ignora grupos, não marca como lida, não recusa ligação e aponta o webhook para o painel.
 */
export async function conectarInstancia(instance: string, webhookUrl: string, cfg = evoCfg(), fetcher: typeof fetch = fetch, segredoHeader: string | null = null): Promise<{ estado: string; qr: string | null; error?: string }> {
  if (!cfg) return { estado: "sem_configuracao", qr: null, error: "Evolution não configurado no servidor." };
  const h = { apikey: cfg.key, "Content-Type": "application/json" };
  const webhook = { enabled: true, url: webhookUrl, byEvents: false, base64: false, events: ["MESSAGES_UPSERT"], ...(segredoHeader ? { headers: { "x-evo-token": segredoHeader } } : {}) };
  let estado = await estadoInstancia(instance, cfg, fetcher);
  let qr: string | null = null;
  if (estado === "inexistente") {
    const r = await fetcher(`${cfg.url}/instance/create`, { method: "POST", headers: h, signal: AbortSignal.timeout(30_000), body: JSON.stringify({
      instanceName: instance, integration: "WHATSAPP-BAILEYS", qrcode: true, groupsIgnore: true, readMessages: false, readStatus: false, alwaysOnline: false, rejectCall: false, syncFullHistory: false, webhook,
    }) });
    if (!r.ok) return { estado, qr: null, error: `Evolution não criou a instância (${r.status}).` };
    const j: any = await r.json().catch(() => ({}));
    qr = j?.qrcode?.base64 ? String(j.qrcode.base64) : null;
    estado = "connecting";
  } else {
    // Instância que já existia: garante as mesmas proteções (ignorar grupos, não marcar como lida).
    await fetcher(`${cfg.url}/settings/set/${encodeURIComponent(instance)}`, { method: "POST", headers: h, signal: AbortSignal.timeout(20_000), body: JSON.stringify({ rejectCall: false, groupsIgnore: true, alwaysOnline: false, readMessages: false, readStatus: false, syncFullHistory: false }) }).catch(() => undefined);
    const w = await fetcher(`${cfg.url}/webhook/set/${encodeURIComponent(instance)}`, { method: "POST", headers: h, signal: AbortSignal.timeout(20_000), body: JSON.stringify({ webhook }) });
    if (!w.ok) return { estado, qr: null, error: `Evolution não aceitou o webhook (${w.status}).` };
  }
  if (estado !== "open" && !qr) {
    const c = await fetcher(`${cfg.url}/instance/connect/${encodeURIComponent(instance)}`, { headers: { apikey: cfg.key }, signal: AbortSignal.timeout(30_000) });
    const j: any = c.ok ? await c.json().catch(() => ({})) : {};
    qr = j?.base64 ? String(j.base64) : null;
  }
  return { estado, qr };
}

type ItemMsg = { at: string; from: "lead" | "nos"; text: string; auto?: boolean; ia?: boolean; via?: "evolution" };
/** Mensagens do DataCrazy + do Evolution numa lista só, em ordem; a mesma frase no mesmo minuto conta uma vez. */
export function juntarMensagens(entry: { at?: string; items?: ItemMsg[] } | null, wa: { body: string; at: string; from_me: boolean; source: string }[]) {
  if (!wa.length) return entry;
  const base: ItemMsg[] = [...(entry?.items || [])];
  const chave = (m: { at: string; from: string; text: string }) => `${m.from}|${String(m.at).slice(0, 16)}|${m.text.trim().slice(0, 80)}`;
  const vistos = new Set(base.map(chave));
  for (const w of wa) {
      const it: ItemMsg = { at: w.at, from: w.from_me ? "nos" : "lead", text: String(w.body || "").slice(0, 600) || "[anexo]", via: "evolution", ...(w.source.startsWith("ia") ? { ia: true } : {}) };
      if (!vistos.has(chave(it))) { vistos.add(chave(it)); base.push(it); }
  }
  base.sort((x, y) => Date.parse(x.at) - Date.parse(y.at));
  return { at: entry?.at || wa[0].at, items: base.slice(-60) };
}

/** 04/12: baixa a mídia de uma mensagem (imagem, áudio) em base64 pelo Evolution. */
export async function midiaBase64(instance: string, id: string, cfg = evoCfg(), fetcher: typeof fetch = fetch): Promise<{ b64: string; mime: string } | null> {
  if (!cfg) return null;
  try {
    const r = await fetcher(`${cfg.url}/chat/getBase64FromMediaMessage/${encodeURIComponent(instance)}`, {
      method: "POST", headers: { "Content-Type": "application/json", apikey: cfg.key },
      body: JSON.stringify({ message: { key: { id } }, convertToMp4: false }), signal: AbortSignal.timeout(30_000),
    });
    if (!r.ok) return null;
    const j: any = await r.json().catch(() => null);
    const b64 = String(j?.base64 || "").replace(/^data:[^,]+,/, "");
    return b64 ? { b64, mime: String(j?.mimetype || "application/octet-stream").split(";")[0] } : null;
  } catch { return null; }
}
