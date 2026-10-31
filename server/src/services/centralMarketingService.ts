// Central de Marketing do @kaue.fontana: lê os cards da lista "Gestor fontana" no ClickUp
// e o que já saiu no Instagram, e monta a fila do dia, a semana e os alertas.
// Fase 1 sem tabelas novas: o ClickUp é a fonte e as metas ficam no código.

const DAY = 86_400_000;
const TZ_OFFSET = -3 * 3600_000; // America/Sao_Paulo (sem horário de verão)

export const CENTRAL_LIST_ID = process.env.CENTRAL_MKT_CLICKUP_LIST || "901318391679";
export const METAS = { feed: 4, reels: 2, stories: 10 };

export type CardState = "revisao" | "standby" | "aprovado" | "programado" | "postado" | "fechado";
export type Formato = "reel" | "story" | "carrossel" | "estatico";
export type Card = {
  id: string; name: string; title: string; status: string; state: CardState; tags: string[];
  due: number | null; day: string | null; hour: string | null; formato: Formato; url: string; thumb: string | null; corrigido: boolean;
};

const clickupKey = () => process.env.CHAVE_CLICKUP?.replace(/['"\r\n]+/g, "").trim() || "";

export function localDay(ms: number) { return new Date(ms + TZ_OFFSET).toISOString().slice(0, 10); }
export function dayStart(day: string) { return Date.parse(`${day}T00:00:00Z`) - TZ_OFFSET; }

export function formatoDe(name: string): Formato {
  const n = name.toLowerCase();
  if (/\breels?\b|cinema em cenas|v[ií]deo/.test(n)) return "reel";
  if (/\bstor(y|ies)\b/.test(n)) return "story";
  if (/carrossel|cards?\b|\[not[ií]cia\]/.test(n)) return "carrossel";
  return "estatico";
}

export function estadoDe(status: string, tags: string[]): CardState {
  const s = status.toLowerCase();
  if (s === "postado") return "postado";
  if (s === "aprovado") return tags.includes("programado") ? "programado" : "aprovado";
  if (s === "stand-by") return "standby";
  if (s === "revisão" || s === "revisao") return "revisao";
  return "fechado";
}

export function toCard(t: any): Card {
  const tags = (t.tags || []).map((g: any) => String(g.name).toLowerCase());
  const due = t.due_date ? Number(t.due_date) : null;
  const name = String(t.name || "");
  const hour = name.match(/\((\d{1,2})h(\d{2})?\)\s*$/);
  const img = (t.attachments || []).find((a: any) => /^(png|jpe?g|webp)$/i.test(a.extension || ""));
  const parts = name.split(" — ");
  return {
    id: t.id, name, title: parts.length >= 4 ? parts.slice(3).join(" — ").replace(/\s*\(\d{1,2}h\d{0,2}\)\s*$/, "") : name,
    status: t.status?.status || "", state: estadoDe(t.status?.status || "", tags), tags,
    due, day: due ? localDay(due) : null, hour: hour ? `${hour[1].padStart(2, "0")}h${hour[2] || ""}` : null,
    formato: formatoDe(parts[2] || name), url: t.url, thumb: img?.thumbnail_large || img?.url || null, corrigido: tags.includes("corrigido"),
  };
}

async function clickup(path: string, init: RequestInit = {}) {
  const key = clickupKey();
  if (!key) throw new Error("ClickUp não configurado no servidor.");
  const res = await fetch(`https://api.clickup.com/api/v2${path}`, { ...init, headers: { Authorization: key, "Content-Type": "application/json", ...(init.headers || {}) }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`ClickUp respondeu ${res.status}.`);
  return res.json();
}

const cache = new Map<string, { until: number; cards: Card[] }>();
export async function listCards(fromDay: string, days: number, fetcher = clickup): Promise<Card[]> {
  const key = `${fromDay}:${days}`;
  const hit = cache.get(key);
  if (hit && hit.until > Date.now()) return hit.cards;
  const gt = dayStart(fromDay) - 1, lt = dayStart(fromDay) + days * DAY;
  const out: Card[] = [];
  for (let page = 0; page < 5; page++) {
    const r = await fetcher(`/list/${CENTRAL_LIST_ID}/task?include_closed=true&subtasks=true&page=${page}&due_date_gt=${gt}&due_date_lt=${lt}&order_by=due_date&reverse=true`);
    const tasks = r?.tasks || [];
    out.push(...tasks.map(toCard));
    if (tasks.length < 100) break;
  }
  out.sort((a, b) => (a.due || 0) - (b.due || 0));
  cache.set(key, { until: Date.now() + 60_000, cards: out });
  return out;
}

export async function aprovarCard(id: string, fetcher = clickup) {
  if (!/^[a-z0-9]{6,12}$/i.test(id)) throw new Error("Card inválido.");
  const t = await fetcher(`/task/${id}`);
  if (String(t?.list?.id) !== CENTRAL_LIST_ID) throw new Error("Esse card não é da lista do @kaue.fontana.");
  await fetcher(`/task/${id}`, { method: "PUT", body: JSON.stringify({ status: "aprovado" }) });
  cache.clear();
}

// ---- Instagram (o que realmente saiu hoje) ----
const igToken = () => process.env.META_IG_TOKEN_PUBLICAR || process.env.INST_API_KEY_KAUE || "";
const igAccount = () => process.env.META_INSTAGRAM_ACCOUNT_ID || "";
export type IgHoje = { feed: number; reels: number; stories: number; limite: { usado: number; total: number } | null; erro: string | null };

async function graph(path: string, params: Record<string, string>) {
  const url = new URL(`https://graph.facebook.com/v23.0/${path}`);
  url.search = new URLSearchParams(params).toString();
  const res = await fetch(url, { headers: { Authorization: `Bearer ${igToken()}` }, signal: AbortSignal.timeout(12000) });
  const body = await res.json();
  if (!res.ok || body.error) throw new Error(`Meta: ${body.error?.message || res.status}`);
  return body;
}

let igCache: { until: number; data: IgHoje } | null = null;
export async function instagramHoje(day: string, g = graph): Promise<IgHoje> {
  if (igCache && igCache.until > Date.now()) return igCache.data;
  const data: IgHoje = { feed: 0, reels: 0, stories: 0, limite: null, erro: null };
  if (!igToken() || !igAccount()) { data.erro = "Instagram não configurado no servidor."; return data; }
  const start = dayStart(day);
  try {
    const media = await g(`${igAccount()}/media`, { fields: "media_product_type,timestamp", limit: "25" });
    for (const m of media.data || []) {
      if (Date.parse(m.timestamp) < start) continue;
      if (m.media_product_type === "REELS") data.reels++; else data.feed++;
    }
    const stories = await g(`${igAccount()}/stories`, { fields: "timestamp", limit: "50" });
    data.stories = (stories.data || []).filter((s: any) => Date.parse(s.timestamp) >= start).length;
    const lim = await g(`${igAccount()}/content_publishing_limit`, { fields: "quota_usage,config" }).catch(() => null);
    const l = lim?.data?.[0];
    if (l) data.limite = { usado: l.quota_usage ?? 0, total: l.config?.quota_total ?? 50 };
  } catch (e: any) { data.erro = e.message; }
  igCache = { until: Date.now() + 120_000, data };
  return data;
}

// ---- Alertas ----
export type Alerta = { nivel: "critico" | "atencao"; texto: string; detalhe: string; cardId?: string; url?: string };
export function alertas(cards: Card[], ig: IgHoje, now = Date.now()): Alerta[] {
  const hoje = localDay(now), out: Alerta[] = [];
  for (const c of cards.filter((c) => c.day === hoje && c.state === "revisao" && c.due && c.due > now)) {
    const h = (c.due! - now) / 3600_000;
    out.push({ nivel: h <= 2 ? "critico" : "atencao", texto: `"${c.title}" aguarda sua aprovação`, detalhe: `Sai às ${c.hour || "hoje"}; faltam ${h < 1 ? Math.round(h * 60) + " min" : h.toFixed(1).replace(".", ",") + " h"}.`, cardId: c.id, url: c.url });
  }
  for (const c of cards.filter((c) => c.day === hoje && c.state === "aprovado" && c.due && c.due > now && c.due - now < 3 * 3600_000))
    out.push({ nivel: "atencao", texto: `"${c.title}" está aprovado mas não programado`, detalhe: "Ainda não entrou na fila de publicação.", cardId: c.id, url: c.url });
  for (const c of cards.filter((c) => c.day === hoje && c.due && c.due < now && c.state !== "postado" && c.state !== "fechado"))
    out.push(c.state === "programado"
      ? { nivel: "atencao", texto: `"${c.title}" passou do horário e segue como programado`, detalhe: `Era para ${c.hour || "hoje"}; confirme se saiu no Instagram e marque como postado.`, cardId: c.id, url: c.url }
      : { nivel: "critico", texto: `"${c.title}" passou do horário e não saiu`, detalhe: `Era para ${c.hour || "hoje"}; status no ClickUp: ${c.status}.`, cardId: c.id, url: c.url });
  const hora = new Date(now + TZ_OFFSET).getUTCHours();
  if (!ig.erro && hora >= 15 && ig.stories < METAS.stories)
    out.push({ nivel: "atencao", texto: `Stories abaixo da meta: ${ig.stories} de ${METAS.stories}`, detalhe: "Já passou das 15h." });
  if (ig.limite && ig.limite.usado >= ig.limite.total * 0.8)
    out.push({ nivel: "atencao", texto: `Limite de publicação perto do fim: ${ig.limite.usado} de ${ig.limite.total}`, detalhe: "Limite da Meta nas últimas 24h." });
  if (ig.erro) out.push({ nivel: "atencao", texto: "Não foi possível ler o Instagram agora", detalhe: ig.erro });
  return out.sort((a, b) => (a.nivel === b.nivel ? 0 : a.nivel === "critico" ? -1 : 1));
}
