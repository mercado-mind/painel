/**
 * Consultas do bot do WhatsApp ao Mercado Livre, com o token do PRÓPRIO cliente e no servidor.
 * O token nunca sai daqui: a ponte (wa-relay-claude) manda "grupo + consulta" e recebe só a resposta.
 * Isolamento: no modo grupo, o cliente é descoberto pelo grupo (ml_tokens.whatsapp_group_jid) e toda
 * consulta é presa à conta (seller) dele. Somente GET, só rotas da lista abaixo.
 */
import { supabase } from "../config/supabase";
import { MLTokenService } from "./mlTokenService";

const ML = "https://api.mercadolibre.com";
const MAX_BYTES = 60_000;
export const GROUP_JID = /^[0-9-]+@g\.us$/;

export type BotScope = { mode: "grupo" | "admin"; group_jid?: string; client?: string };
export type BotClient = { owner_id: string; client_name: string | null; list_id: string | null; ml_user_id: string | null };

export class BotError extends Error { constructor(public status: number, msg: string) { super(msg); } }

export async function resolveClients(scope: BotScope): Promise<BotClient[]> {
  let q = supabase.from("ml_tokens").select("owner_id, client_name, list_id, ml_user_id");
  if (scope.mode === "grupo") {
    if (!scope.group_jid || !GROUP_JID.test(scope.group_jid)) throw new BotError(400, "grupo inválido");
    q = q.eq("whatsapp_group_jid", scope.group_jid);
  } else {
    const name = String(scope.client || "").trim();
    if (!name) throw new BotError(400, "no modo admin, informe o cliente");
    q = q.ilike("client_name", `%${name.replace(/[%_,()]/g, " ")}%`);
  }
  const { data, error } = await q.limit(10);
  if (error) throw new BotError(500, "falha ao consultar o vínculo");
  return (data || []).map((r: any) => ({ owner_id: r.owner_id, client_name: r.client_name, list_id: r.list_id ? String(r.list_id) : null, ml_user_id: r.ml_user_id ? String(r.ml_user_id) : null }));
}

async function token(c: BotClient): Promise<string> {
  try { return (await MLTokenService.getValidAccessToken(c.owner_id, c.owner_id)).accessToken; }
  catch (e: any) { throw new BotError(424, `A conta ${c.client_name || ""} está sem conexão com o Mercado Livre: ${e?.message || "reconecte a conta"}`); }
}

async function mlGet(tok: string, path: string): Promise<any> {
  const res = await fetch(`${ML}${path}`, { headers: { Authorization: `Bearer ${tok}` }, signal: AbortSignal.timeout(20_000) });
  const txt = await res.text();
  let body: any; try { body = JSON.parse(txt); } catch { body = txt; }
  if (!res.ok) throw new BotError(res.status === 404 ? 404 : 502, `Mercado Livre respondeu ${res.status}: ${String(body?.message || body?.error || "").slice(0, 200)}`);
  return body;
}

const ITEM = /^MLB\d{6,13}$/;
const sellerOf = (item: any) => String(item?.seller_id ?? item?.body?.seller_id ?? "");

/** Dono (conta do escopo) de um anúncio; erro se o anúncio não for de nenhuma conta do escopo. */
async function ownerOfItem(clients: BotClient[], itemId: string): Promise<{ c: BotClient; tok: string }> {
  const first = clients[0];
  const tok0 = await token(first);
  const it = await mlGet(tok0, `/items/${itemId}?attributes=id,seller_id`);
  const c = clients.find((x) => x.ml_user_id && x.ml_user_id === sellerOf(it));
  if (!c) throw new BotError(403, "Esse anúncio não pertence à conta deste grupo.");
  return { c, tok: c === first ? tok0 : await token(c) };
}

function pickAccount(clients: BotClient[], account?: string): BotClient {
  if (clients.length === 1 || !account) return clients[0];
  const a = String(account).toLowerCase();
  return clients.find((c) => c.ml_user_id === account || (c.client_name || "").toLowerCase().includes(a)) || clients[0];
}

function cap(o: any) {
  const s = JSON.stringify(o);
  return s.length <= MAX_BYTES ? o : { truncado: true, aviso: "resposta grande demais; refine a consulta (attributes=, limit=)", parcial: s.slice(0, MAX_BYTES) };
}

/** Contas (seller) de TODOS os clientes da Mercado Mind, para bloquear consulta a outro cliente. */
let allSellers: { at: number; ids: Set<string> } | null = null;
async function mmSellers(): Promise<Set<string>> {
  if (allSellers && Date.now() - allSellers.at < 10 * 60_000) return allSellers.ids;
  const { data } = await supabase.from("ml_tokens").select("ml_user_id").not("ml_user_id", "is", null);
  allSellers = { at: Date.now(), ids: new Set((data || []).map((r: any) => String(r.ml_user_id))) };
  return allSellers.ids;
}

/**
 * Qualquer GET da API do Mercado Livre, com o token do cliente do escopo.
 * "me" ou "{seller}" no caminho viram o seller da conta. Bloqueios de isolamento:
 *  - número de conta (seller) de OUTRO cliente da Mercado Mind no caminho ou na consulta;
 *  - anúncio (MLB) que pertença a OUTRO cliente da Mercado Mind.
 * `apiVersion` vira o cabeçalho Api-Version (rotas de publicidade pedem 1 ou 2).
 */
export async function botMl(scope: BotScope, rawPath: string, account?: string, apiVersion?: string) {
  const clients = (await resolveClients(scope)).filter((c) => c.ml_user_id);
  if (!clients.length) throw new BotError(404, scope.mode === "grupo" ? "Este grupo não está vinculado a nenhuma conta." : "Cliente não encontrado.");
  if (scope.mode === "admin" && clients.length > 1 && !account) throw new BotError(409, `Mais de um cliente com esse nome: ${clients.map((c) => c.client_name).join(", ")}. Seja mais específico.`);

  const c = pickAccount(clients, account);
  let path = String(rawPath || "").trim();
  if (!path.startsWith("/") || path.includes("..") || /[\s#]/.test(path) || /^\/\//.test(path)) throw new BotError(400, "consulta inválida");
  path = path.replace(/\{seller\}|\$SELLER/gi, c.ml_user_id!).replace(/\/users\/me(?=\/|\?|$)/, `/users/${c.ml_user_id}`);

  const own = new Set(clients.map((x) => x.ml_user_id!));
  const others = new Set([...(await mmSellers())].filter((id) => !own.has(id)));
  const nums = path.match(/\d{6,}/g) || [];
  if (nums.some((n) => others.has(n))) throw new BotError(403, "Essa consulta é de outra conta. Só consigo consultar a conta deste grupo.");

  const tok = await token(c);
  const items = [...new Set(path.match(/MLB\d{6,13}/gi) || [])].map((x) => x.toUpperCase()).slice(0, 20);
  if (items.length) {
    const r = await mlGet(tok, `/items?ids=${items.join(",")}&attributes=id,seller_id`).catch(() => []);
    for (const it of Array.isArray(r) ? r : []) {
      const sid = sellerOf(it);
      if (sid && others.has(sid)) throw new BotError(403, "Esse anúncio é de outra conta. Só consigo consultar a conta deste grupo.");
    }
  }

  const headers: Record<string, string> = { Authorization: `Bearer ${tok}` };
  if (apiVersion && /^\d{1,2}$/.test(apiVersion)) headers["Api-Version"] = apiVersion;
  const res = await fetch(`${ML}${path}`, { headers, signal: AbortSignal.timeout(25_000) });
  const txt = await res.text();
  let body: any; try { body = JSON.parse(txt); } catch { body = txt.slice(0, 2000); }
  if (!res.ok) throw new BotError(res.status >= 500 ? 502 : res.status, `Mercado Livre respondeu ${res.status}: ${String(body?.message || body?.error || body || "").slice(0, 300)}`);
  return cap(body);
}
