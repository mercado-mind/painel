/**
 * Lista os grupos do número dedicado (Evolution API, projeto Railway "whatsapp-grupos").
 * Só leitura. Usa EVOLUTION_API_URL, EVOLUTION_API_KEY e EVOLUTION_INSTANCE (opcional: se houver uma instância só, usa ela).
 * A chave nunca vai para log nem para a resposta.
 */
export const GROUP_JID = /^[0-9-]+@g\.us$/;
export type WaGroup = { jid: string; name: string | null; size: number | null };

type Cfg = { url: string; key: string; instance: string | null };
export function evolutionDirectoryCfg(env: NodeJS.ProcessEnv = process.env): Cfg | null {
  const url = (env.EVOLUTION_API_URL || "").trim().replace(/\/+$/, "");
  const key = (env.EVOLUTION_API_KEY || "").trim();
  if (!/^https:\/\//.test(url) || !key) return null;
  return { url, key, instance: (env.EVOLUTION_INSTANCE || "").trim() || null };
}

export function normalizeGroups(raw: any): WaGroup[] {
  const arr = Array.isArray(raw) ? raw : Array.isArray(raw?.groups) ? raw.groups : [];
  return arr
    .map((g: any) => ({ jid: String(g?.id || g?.jid || ""), name: g?.subject ? String(g.subject).trim() : null, size: Number.isFinite(Number(g?.size)) ? Number(g.size) : null }))
    .filter((g: WaGroup) => GROUP_JID.test(g.jid))
    .sort((a: WaGroup, b: WaGroup) => (a.name || "").localeCompare(b.name || "", "pt-BR"));
}

export function pickInstance(configured: string | null, list: any[]): string | null {
  const names = (Array.isArray(list) ? list : []).map((i) => String(i?.name ?? i?.instance?.instanceName ?? i?.instanceName ?? "")).filter(Boolean);
  if (configured) return names.includes(configured) ? configured : null;
  return names.length === 1 ? names[0] : null;
}

async function call(cfg: Cfg, path: string): Promise<any> {
  const res = await fetch(`${cfg.url}${path}`, { headers: { apikey: cfg.key }, signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`Evolution respondeu ${res.status}`);
  return res.json();
}

let cache: { at: number; groups: WaGroup[]; instance: string } | null = null;
const TTL_MS = 5 * 60_000;

/** Grupos do número (cache de 5 min; `fresh` ignora o cache). */
export async function listWhatsappGroups(fresh = false): Promise<{ instance: string; groups: WaGroup[] }> {
  const cfg = evolutionDirectoryCfg();
  if (!cfg) throw Object.assign(new Error("WhatsApp (Evolution) não configurado no servidor."), { status: 503 });
  if (!fresh && cache && Date.now() - cache.at < TTL_MS) return cache;
  const instance = pickInstance(cfg.instance, await call(cfg, "/instance/fetchInstances"));
  if (!instance) throw Object.assign(new Error("Instância do WhatsApp não encontrada: confira EVOLUTION_INSTANCE."), { status: 503 });
  const groups = normalizeGroups(await call(cfg, `/group/fetchAllGroups/${encodeURIComponent(instance)}?getParticipants=false`));
  cache = { at: Date.now(), groups, instance };
  return cache;
}
