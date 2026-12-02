/**
 * Áudio do lead vira texto antes da IA responder (02/12). Baixa o áudio pela Evolution (base64) e transcreve na OpenAI.
 * Sem OPENAI_API_KEY no servidor, não faz nada: a mensagem segue como "[áudio]" e a IA pede para escrever.
 */
import { supabase } from "../config/supabase";
import { evoCfg } from "./sdrEvolution";

export const transcricaoAtiva = (env: NodeJS.ProcessEnv = process.env) => !!(env.OPENAI_API_KEY || "").trim();

async function base64DoAudio(instance: string, id: string, fetcher: typeof fetch): Promise<{ b64: string; mime: string } | null> {
  const cfg = evoCfg();
  if (!cfg) return null;
  const r = await fetcher(`${cfg.url}/chat/getBase64FromMediaMessage/${encodeURIComponent(instance)}`, {
    method: "POST", headers: { "Content-Type": "application/json", apikey: cfg.key },
    body: JSON.stringify({ message: { key: { id } }, convertToMp4: false }), signal: AbortSignal.timeout(30_000),
  });
  if (!r.ok) return null;
  const j: any = await r.json().catch(() => null);
  const b64 = String(j?.base64 || "").replace(/^data:[^,]+,/, "");
  return b64 ? { b64, mime: String(j?.mimetype || "audio/ogg").split(";")[0] } : null;
}

export async function transcrever(instance: string, id: string, fetcher: typeof fetch = fetch): Promise<string | null> {
  const key = (process.env.OPENAI_API_KEY || "").trim();
  if (!key) return null;
  const a = await base64DoAudio(instance, id, fetcher).catch(() => null);
  if (!a) return null;
  const ext = /mpeg|mp3/.test(a.mime) ? "mp3" : /mp4|m4a/.test(a.mime) ? "m4a" : /wav/.test(a.mime) ? "wav" : "ogg";
  const fd = new FormData();
  fd.append("file", new Blob([Buffer.from(a.b64, "base64")], { type: a.mime }), `audio.${ext}`);
  fd.append("model", process.env.SDR_TRANSCRICAO_MODEL?.trim() || "gpt-4o-mini-transcribe");
  fd.append("language", "pt");
  const r = await fetcher("https://api.openai.com/v1/audio/transcriptions", { method: "POST", headers: { Authorization: `Bearer ${key}` }, body: fd, signal: AbortSignal.timeout(60_000) });
  if (!r.ok) { console.error("[SDR-AUDIO] transcrição falhou:", r.status, (await r.text().catch(() => "")).slice(0, 160)); return null; }
  const j: any = await r.json().catch(() => null);
  const t = String(j?.text || "").trim();
  return t ? t.slice(0, 1800) : null;
}

/** Transcreve os áudios recebidos ainda sem texto (só os do lead, até 5 por vez) e grava no banco. Devolve quantos transcreveu. */
export async function transcreverPendentes(pk: string, instance: string): Promise<number> {
  if (!transcricaoAtiva()) return 0;
  const { data } = await supabase.from("sdr_wa_messages").select("id").eq("phone_key", pk).eq("instance", instance).eq("from_me", false).eq("body", "[áudio]").order("at", { ascending: false }).limit(5);
  let n = 0;
  for (const m of (data || []) as any[]) {
    const t = await transcrever(instance, String(m.id)).catch(() => null);
    if (!t) continue;
    await supabase.from("sdr_wa_messages").update({ body: `[áudio] ${t}` }).eq("id", m.id);
    n++;
  }
  return n;
}
