/**
 * Transcrição dos áudios das conversas (para a visão da IA ler o que o lead falou por áudio).
 * Só roda com OPENAI_API_KEY no worker. Cada áudio é transcrito uma vez (cache em crm_config) e só de URLs do DataCrazy.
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

/** Preenche o texto dos áudios das mensagens (mais recentes primeiro), até `max` áudios novos por chamada. */
export async function transcribeAudios(messages: any[], max = 5): Promise<{ transcribed: number; failed: number }> {
  if (!hasTranscriber()) return { transcribed: 0, failed: 0 };
  const cache = await readCfg<TranscriptCache>(SDR_TRANSCRIPTS_KEY, {});
  let transcribed = 0, failed = 0, changed = false;
  for (const m of messages) {
    const att = (m?.attachments || []).find((a: any) => /audio/i.test(String(a?.type || a?.mimeType || "")));
    if (!att || !m?.id) continue;
    const id = String(m.id);
    if (cache[id]) { m.__transcript = cache[id].text; continue; }
    if (transcribed + failed >= max || !isAllowedAudioUrl(String(att.url || ""))) continue;
    try {
      const res = await fetch(att.url, { signal: AbortSignal.timeout(30_000) });
      const len = Number(res.headers.get("content-length") || 0);
      if (!res.ok || len > MAX_BYTES) { failed++; continue; }
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length > MAX_BYTES) { failed++; continue; }
      const r = await getClient().audio.transcriptions.create({ file: await toFile(buf, "audio.ogg", { type: att.mimeType || "audio/ogg" }), model: MODEL(), language: "pt" });
      const text = String((r as any)?.text || "").trim().slice(0, 2000);
      cache[id] = { text, at: new Date().toISOString() }; m.__transcript = text; transcribed++; changed = true;
    } catch { failed++; }
  }
  if (changed) {
    const keep = Object.entries(cache).sort((a, b) => b[1].at.localeCompare(a[1].at)).slice(0, 800);
    await writeCfg(SDR_TRANSCRIPTS_KEY, Object.fromEntries(keep));
  }
  return { transcribed, failed };
}
