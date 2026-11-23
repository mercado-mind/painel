/**
 * WhatsApp em grupos pela Evolution API (projeto Railway "whatsapp-grupos", número dedicado).
 * - Envio: lê whatsapp_outbox (status "pendente"), manda um por vez com intervalo e grava o resultado.
 * - Grupos: de hora em hora copia a lista de grupos do número para whatsapp_groups (para achar o JID pelo nome).
 * Liga só com WHATSAPP_GRUPOS_ENABLED=true e EVOLUTION_API_URL + EVOLUTION_API_KEY definidos.
 * A chave nunca vai para log nem para o banco.
 */
import { supabase } from "../config/supabase";

export const GROUP_JID = /^[0-9-]+@g\.us$/;
const MAX_POR_RODADA = 10;
const INTERVALO_MS = 4_000;

type Cfg = { url: string; key: string; instance: string | null };
export function evolutionCfg(env: NodeJS.ProcessEnv = process.env): Cfg | null {
  if (env.WHATSAPP_GRUPOS_ENABLED !== "true") return null;
  const url = (env.EVOLUTION_API_URL || "").trim().replace(/\/+$/, "");
  const key = (env.EVOLUTION_API_KEY || "").trim();
  if (!/^https:\/\//.test(url) || !key) return null;
  return { url, key, instance: (env.EVOLUTION_INSTANCE || "").trim() || null };
}

async function call(cfg: Cfg, path: string, init: { method?: string; body?: unknown } = {}): Promise<any> {
  const res = await fetch(`${cfg.url}${path}`, {
    method: init.method || "GET",
    headers: { apikey: cfg.key, "Content-Type": "application/json" },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    signal: AbortSignal.timeout(20_000),
  });
  const txt = await res.text();
  let data: any = null;
  try { data = txt ? JSON.parse(txt) : null; } catch { data = txt; }
  if (!res.ok) throw new Error(`Evolution ${res.status}: ${String(typeof data === "string" ? data : JSON.stringify(data)).slice(0, 300)}`);
  return data;
}

/** Nome da instância: a configurada ou, se houver só uma no servidor, essa. */
export function pickInstance(configured: string | null, list: any[]): string | null {
  const names = (Array.isArray(list) ? list : []).map((i) => String(i?.name ?? i?.instance?.instanceName ?? i?.instanceName ?? "")).filter(Boolean);
  if (configured) return names.length === 0 || names.includes(configured) ? configured : null;
  return names.length === 1 ? names[0] : null;
}

async function resolveInstance(cfg: Cfg): Promise<string> {
  const list = await call(cfg, "/instance/fetchInstances");
  const name = pickInstance(cfg.instance, list);
  if (!name) throw new Error("instância não encontrada: defina EVOLUTION_INSTANCE com o nome criado no manager");
  return name;
}

/** Normaliza a lista de grupos devolvida pela Evolution. */
export function normalizeGroups(raw: any): { jid: string; name: string | null; size: number | null }[] {
  const arr = Array.isArray(raw) ? raw : Array.isArray(raw?.groups) ? raw.groups : [];
  return arr
    .map((g: any) => ({ jid: String(g?.id || g?.jid || ""), name: g?.subject ? String(g.subject) : null, size: Number.isFinite(Number(g?.size)) ? Number(g.size) : null }))
    .filter((g: any) => GROUP_JID.test(g.jid));
}

export async function syncWhatsappGroups(): Promise<string> {
  const cfg = evolutionCfg();
  if (!cfg) return "desligado";
  const instance = await resolveInstance(cfg);
  const st = await call(cfg, `/instance/connectionState/${encodeURIComponent(instance)}`).catch((e: any) => ({ error: e.message }));
  const state = st?.instance?.state || st?.state || null;
  await supabase.from("whatsapp_status").upsert({ instance, state, checked_at: new Date().toISOString(), detail: st?.error ? String(st.error).slice(0, 300) : null });
  if (state !== "open") return `instância ${instance}: ${state || "sem estado"} (grupos não sincronizados)`;
  const groups = normalizeGroups(await call(cfg, `/group/fetchAllGroups/${encodeURIComponent(instance)}?getParticipants=false`));
  const now = new Date().toISOString();
  if (groups.length) {
    const { error } = await supabase.from("whatsapp_groups").upsert(groups.map((g) => ({ ...g, instance, synced_at: now })));
    if (error) throw new Error(`gravar grupos: ${error.message}`);
  }
  await supabase.from("whatsapp_groups").delete().eq("instance", instance).lt("synced_at", now);
  return `instância ${instance}: ${groups.length} grupos`;
}

export async function sendWhatsappOutbox(): Promise<string> {
  const cfg = evolutionCfg();
  if (!cfg) return "desligado";
  const { data: pend, error } = await supabase.from("whatsapp_outbox").select("id, jid, text").eq("status", "pendente").order("created_at").limit(MAX_POR_RODADA);
  if (error) throw new Error(`ler fila: ${error.message}`);
  if (!pend?.length) return "nada";
  const instance = await resolveInstance(cfg);
  let ok = 0, fail = 0;
  for (const m of pend) {
    // Reserva a linha (evita envio duplo se duas rodadas se cruzarem).
    const { data: claimed } = await supabase.from("whatsapp_outbox").update({ status: "enviando" }).eq("id", m.id).eq("status", "pendente").select("id");
    if (!claimed?.length) continue;
    try {
      if (!GROUP_JID.test(m.jid)) throw new Error("destino não é um grupo");
      const r = await call(cfg, `/message/sendText/${encodeURIComponent(instance)}`, { method: "POST", body: { number: m.jid, text: m.text } });
      await supabase.from("whatsapp_outbox").update({ status: "enviado", sent_at: new Date().toISOString(), message_id: r?.key?.id ? String(r.key.id) : null, error: null }).eq("id", m.id);
      ok++;
    } catch (e: any) {
      await supabase.from("whatsapp_outbox").update({ status: "erro", error: String(e?.message || e).slice(0, 500) }).eq("id", m.id);
      fail++;
    }
    await new Promise((r) => setTimeout(r, INTERVALO_MS));
  }
  return `${ok} enviadas, ${fail} com erro`;
}
