/**
 * Transcrição dos áudios das conversas (para a visão da IA ler o que o lead falou por áudio).
 * O worker põe os áudios na fila; a API do painel transcreve com a chave da OpenAI que já existe (OPENAI_KEY_TEXT).
 * Cada áudio é transcrito uma vez (cache em crm_config) e só de URLs do DataCrazy.
 */
import OpenAI, { toFile } from "openai";
import { readCfg, writeCfg } from "./comercialData";

export const SDR_TRANSCRIPTS_KEY = "sdr_transcripts";
const MAX_BYTES = 15 * 1024 * 1024;
const MODEL = () => process.env.SDR_TRANSCRIBE_MODEL?.trim() || "gpt-4o-mini-transcribe";
/** Aceita a chave própria (OPENAI_API_KEY) ou a mesma chave de texto que a API do painel já usa (OPENAI_KEY_TEXT). */
const openAiKey = () => process.env.OPENAI_API_KEY?.trim() || process.env.OPENAI_KEY_TEXT?.trim() || "";
export const hasTranscriber = () => !!openAiKey();

/** Só baixa áudio do CDN do DataCrazy (evita o servidor buscar endereço qualquer). */
export const isAllowedAudioUrl = (u: string) => { try { const h = new URL(u).hostname; return /(^|\.)datacrazy\.io$/.test(h) && u.startsWith("https://"); } catch { return false; } };

let client: OpenAI | null = null;
const getClient = () => (client ??= new OpenAI({ apiKey: openAiKey(), timeout: 90_000, maxRetries: 1 }));

export type TranscriptCache = Record<string, { text: string; at: string }>;

export const SDR_AUDIO_QUEUE_KEY = "sdr_audio_queue";
export type AudioItem = { msgId: string; url: string; mime: string; leadId: string; at: string };

const audioOf = (m: any) => (m?.attachments || []).find((a: any) => /audio/i.test(String(a?.type || a?.mimeType || "")));

/**
 * Worker: coloca nas mensagens o texto dos áudios já transcritos e põe na fila os que faltam.
 * Quem transcreve é a API do painel (usa a chave da OpenAI que o painel já tem, OPENAI_KEY_TEXT).
 */
export async function fillTranscripts(messages: any[], leadId: string): Promise<{ cached: number; queued: number }> {
  const cache = await readCfg<TranscriptCache>(SDR_TRANSCRIPTS_KEY, {});
  const queue = await readCfg<AudioItem[]>(SDR_AUDIO_QUEUE_KEY, []);
  const inQueue = new Set(queue.map((q) => q.msgId));
  let cached = 0, queued = 0;
  for (const m of messages) {
    const att = audioOf(m); if (!att || !m?.id) continue;
    const id = String(m.id);
    if (cache[id]) { m.__transcript = cache[id].text; cached++; continue; }
    if (!inQueue.has(id) && isAllowedAudioUrl(String(att.url || ""))) { queue.push({ msgId: id, url: String(att.url), mime: String(att.mimeType || "audio/ogg"), leadId, at: String(m.createdAt || "") }); inQueue.add(id); queued++; }
  }
  if (queued) await writeCfg(SDR_AUDIO_QUEUE_KEY, queue.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 300)); // mais recentes primeiro
  return { cached, queued };
}

/** API do painel: transcreve até `max` áudios da fila (chamada pela tela enquanto ela está aberta). */
export async function processAudioQueue(max = 2): Promise<{ done: number; failed: number; pending: number }> {
  if (!hasTranscriber()) return { done: 0, failed: 0, pending: (await readCfg<AudioItem[]>(SDR_AUDIO_QUEUE_KEY, [])).length };
  const queue = await readCfg<AudioItem[]>(SDR_AUDIO_QUEUE_KEY, []);
  const cache = await readCfg<TranscriptCache>(SDR_TRANSCRIPTS_KEY, {});
  const take = queue.slice(0, max);
  let done = 0, failed = 0;
  const finished = new Set<string>();
  for (const it of take) {
    if (cache[it.msgId]) { finished.add(it.msgId); continue; }
    try {
      if (!isAllowedAudioUrl(it.url)) { finished.add(it.msgId); failed++; continue; }
      const res = await fetch(it.url, { signal: AbortSignal.timeout(20_000) });
      const len = Number(res.headers.get("content-length") || 0);
      if (!res.ok || len > MAX_BYTES) { finished.add(it.msgId); failed++; continue; }
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length > MAX_BYTES) { finished.add(it.msgId); failed++; continue; }
      const r = await getClient().audio.transcriptions.create({ file: await toFile(buf, "audio.ogg", { type: it.mime || "audio/ogg" }), model: MODEL(), language: "pt" });
      cache[it.msgId] = { text: String((r as any)?.text || "").trim().slice(0, 2000), at: new Date().toISOString() };
      finished.add(it.msgId); done++;
    } catch { failed++; finished.add(it.msgId); }
  }
  if (done) {
    const keep = Object.entries(cache).sort((a, b) => b[1].at.localeCompare(a[1].at)).slice(0, 800);
    await writeCfg(SDR_TRANSCRIPTS_KEY, Object.fromEntries(keep));
  }
  const rest = (await readCfg<AudioItem[]>(SDR_AUDIO_QUEUE_KEY, [])).filter((q) => !finished.has(q.msgId));
  await writeCfg(SDR_AUDIO_QUEUE_KEY, rest);
  return { done, failed, pending: rest.length };
}
