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

/** Executa uma consulta permitida. `path` como na API do ML; use "me" no lugar do seller (ex.: /users/me/items/search?q=...). */
export async function botMl(scope: BotScope, rawPath: string, account?: string) {
  const clients = (await resolveClients(scope)).filter((c) => c.ml_user_id);
  if (!clients.length) throw new BotError(404, scope.mode === "grupo" ? "Este grupo não está vinculado a nenhuma conta." : "Cliente não encontrado.");
  if (scope.mode === "admin" && clients.length > 1 && !account) throw new BotError(409, `Mais de um cliente com esse nome: ${clients.map((c) => c.client_name).join(", ")}. Seja mais específico.`);

  const path = String(rawPath || "").trim();
  if (!path.startsWith("/") || path.includes("..") || /[\s#]/.test(path)) throw new BotError(400, "consulta inválida");
  const url = new URL(`${ML}${path}`);
  const p = url.pathname.replace(/\/+$/, "");
  const qs = url.searchParams;
  let m: RegExpMatchArray | null;

  // Anúncio, descrição, visitas e perguntas de um anúncio: confere o dono.
  if ((m = p.match(/^\/items\/(MLB\d+)(\/description|\/visits\/time_window)?$/)) && ITEM.test(m[1])) {
    const { tok } = await ownerOfItem(clients, m[1]);
    return cap(await mlGet(tok, `${p}${url.search}`));
  }
  if (p === "/questions/search" && ITEM.test(qs.get("item") || "")) {
    const { tok } = await ownerOfItem(clients, qs.get("item")!);
    return cap(await mlGet(tok, `/questions/search?${qs.toString()}`));
  }
  // Vários anúncios: devolve só os da conta.
  if (p === "/items" && qs.get("ids")) {
    const ids = qs.get("ids")!.split(",").filter((x) => ITEM.test(x)).slice(0, 20);
    if (!ids.length) throw new BotError(400, "ids inválidos");
    const c = pickAccount(clients, account);
    const res = await mlGet(await token(c), `/items?ids=${ids.join(",")}${qs.get("attributes") ? `&attributes=${encodeURIComponent(qs.get("attributes")!)}` : ""}`);
    const own = new Set(clients.map((x) => x.ml_user_id));
    return cap((Array.isArray(res) ? res : []).filter((r: any) => own.has(sellerOf(r))));
  }
  if (p === "/visits/items" && qs.get("ids")) {
    const ids = qs.get("ids")!.split(",").filter((x) => ITEM.test(x)).slice(0, 20);
    const checked = await Promise.all(ids.map((id) => ownerOfItem(clients, id)));
    return cap(await mlGet(checked[0].tok, `/visits/items?ids=${ids.join(",")}`));
  }
  // Rotas da conta: o seller é sempre o da conta, nunca o informado.
  const c = pickAccount(clients, account);
  const tok = await token(c);
  if (p === "/users/me" || p === `/users/${c.ml_user_id}`) return cap(await mlGet(tok, `/users/${c.ml_user_id}`));
  if (/^\/users\/(me|\d+)\/items\/search$/.test(p)) return cap(await mlGet(tok, `/users/${c.ml_user_id}/items/search${url.search}`));
  if (p === "/orders/search") { qs.set("seller", c.ml_user_id!); return cap(await mlGet(tok, `/orders/search?${qs.toString()}`)); }
  if ((m = p.match(/^\/orders\/(\d+)$/))) {
    const o = await mlGet(tok, p);
    if (String(o?.seller?.id || "") !== c.ml_user_id) throw new BotError(403, "Esse pedido não pertence à conta deste grupo.");
    return cap(o);
  }
  if (p === "/questions/search" && !qs.get("item")) { qs.set("seller_id", c.ml_user_id!); return cap(await mlGet(tok, `/questions/search?${qs.toString()}`)); }
  if (/^\/users\/(me|\d+)\/items_visits$/.test(p)) return cap(await mlGet(tok, `/users/${c.ml_user_id}/items_visits${url.search}`));
  throw new BotError(400, "Consulta não permitida. Permitidas: /items/{MLB}, /items/{MLB}/description, /items/{MLB}/visits/time_window, /items?ids=, /visits/items?ids=, /questions/search, /users/me, /users/me/items/search, /users/me/items_visits, /orders/search, /orders/{id}.");
}
