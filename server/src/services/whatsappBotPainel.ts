/**
 * Dados do PAINEL para o bot do WhatsApp (precificação, metas, métricas, tarefas e anúncios).
 * Mesmo isolamento do botMl: o cliente vem do escopo (grupo -> ml_tokens.whatsapp_group_jid).
 * Cada função devolve um resumo pronto para responder, para o bot não precisar de várias chamadas.
 */
import { supabase } from "../config/supabase";
import { BotClient, BotError, BotScope, resolveClients } from "./whatsappBotService";
import { goalProgress, GoalError } from "./clientGoalsService";
import { sumCommerceDaily } from "./clientCommerceMetricsService";
import { previousLocalDate } from "../utils/commerceDaily";
import { ClickUpService } from "./clickupService";

const r2 = (n: any) => (n === null || n === undefined || !Number.isFinite(Number(n)) ? null : Math.round(Number(n) * 100) / 100);
const DATE = /^\d{4}-\d{2}-\d{2}$/;

async function clientsOf(scope: BotScope, account?: string): Promise<BotClient[]> {
  const all = await resolveClients(scope);
  if (!all.length) throw new BotError(404, scope.mode === "grupo" ? "Este grupo não está vinculado a nenhum cliente." : "Cliente não encontrado.");
  if (scope.mode === "admin" && all.length > 1 && !account) {
    const exact = all.filter((c) => (c.client_name || "").toLowerCase() === String(scope.client || "").toLowerCase());
    if (exact.length === 1) return exact;
    throw new BotError(409, `Mais de um cliente com esse nome: ${all.map((c) => c.client_name).join(", ")}. Seja mais específico.`);
  }
  if (account) {
    const a = account.toLowerCase();
    const hit = all.filter((c) => c.ml_user_id === account || (c.client_name || "").toLowerCase().includes(a));
    if (hit.length) return hit;
  }
  return all;
}

/** Precificação salva no painel (custo, preço, tarifa, frete, imposto, lucro, margem), ordenada por margem. */
export async function botPricing(scope: BotScope, opts: { account?: string; order?: string; limit?: number; item?: string } = {}) {
  const clients = await clientsOf(scope, opts.account);
  const ids = clients.map((c) => c.owner_id);
  let q = supabase.from("item_pricing")
    .select("owner_id,item_id,title,cost_price,extra_cost,final_price,ml_fee,shipping_cost,tax_amount,profit,profit_margin,listing_type_id,updated_at")
    .in("owner_id", ids);
  if (opts.item) q = q.eq("item_id", opts.item.toUpperCase());
  const { data, error } = await q;
  if (error) throw new BotError(500, "falha ao ler a precificação");
  const rows = (data || []).filter((r: any) => r.profit_margin !== null);
  const desc = opts.order === "maior";
  rows.sort((a: any, b: any) => (desc ? -1 : 1) * (Number(a.profit_margin) - Number(b.profit_margin)));
  const limit = Math.min(Math.max(Number(opts.limit) || 15, 1), 60);
  const margins = rows.map((r: any) => Number(r.profit_margin));
  const nameOf = (o: string) => clients.find((c) => c.owner_id === o)?.client_name || null;
  return {
    fonte: "painel › Precificação",
    clientes: clients.map((c) => c.client_name),
    resumo: {
      anuncios_precificados: rows.length,
      margem_media: margins.length ? r2(margins.reduce((a, b) => a + b, 0) / margins.length) : null,
      margem_minima: margins.length ? r2(Math.min(...margins)) : null,
      margem_maxima: margins.length ? r2(Math.max(...margins)) : null,
      com_prejuizo: rows.filter((r: any) => Number(r.profit) < 0).length,
      ultima_atualizacao: rows.reduce((m: string, r: any) => (r.updated_at > m ? r.updated_at : m), "") || null,
    },
    ordem: desc ? "maior margem primeiro" : "menor margem primeiro",
    anuncios: rows.slice(0, limit).map((r: any) => ({
      cliente: clients.length > 1 ? nameOf(r.owner_id) : undefined,
      mlb: r.item_id, titulo: r.title, custo: r2(r.cost_price), custo_extra: r2(r.extra_cost), preco: r2(r.final_price),
      tarifa_ml: r2(r.ml_fee), frete: r2(r.shipping_cost), imposto: r2(r.tax_amount), lucro: r2(r.profit), margem_pct: r2(r.profit_margin),
      tipo: r.listing_type_id, atualizado_em: String(r.updated_at || "").slice(0, 10),
    })),
  };
}

/** Meta do mês x realizado (faturamento, investimento em Ads, ROAS, TACOS). */
export async function botGoals(scope: BotScope, opts: { account?: string; month?: string } = {}) {
  const clients = await clientsOf(scope, opts.account);
  const out = [];
  for (const c of clients) {
    try {
      const p = await goalProgress(c.owner_id, opts.month || undefined);
      const g = p.goals;
      const falta = (goal: number | null, real: number) => (goal ? r2(goal - real) : null);
      out.push({
        cliente: c.client_name, mes: p.month, periodo: p.period, dias_fechados: p.daysElapsed, dias_no_mes: p.daysInMonth,
        metas: g || "sem meta cadastrada",
        realizado: { faturamento: r2(p.actual.revenue), investimento_ads: r2(p.actual.adsInvestment), receita_ads: r2(p.actual.adsRevenue), roas: r2(p.actual.roas), tacos_pct: r2(p.actual.tacos), tem_ads: p.actual.adsAvailable },
        distancia: g ? {
          faturamento_pct_da_meta: g.revenue ? r2((p.actual.revenue / g.revenue) * 100) : null,
          faturamento_falta: falta(g.revenue, p.actual.revenue),
          ads_restante_do_planejado: falta(g.ads_investment, p.actual.adsInvestment),
          roas_diferenca: g.roas ? r2(p.actual.roas - g.roas) : null,
          tacos_diferenca_pp: g.tacos ? r2(p.actual.tacos - g.tacos) : null,
        } : null,
      });
    } catch (e: any) {
      out.push({ cliente: c.client_name, erro: e instanceof GoalError ? e.message : "falha ao calcular" });
    }
  }
  return { fonte: "painel › Metas por cliente (dados até ontem)", resultado: out };
}

/** Métricas diárias do painel num período (faturamento, pedidos, visitas, conversão, Ads). */
export async function botMetrics(scope: BotScope, opts: { account?: string; from?: string; to?: string; daily?: boolean } = {}) {
  const clients = await clientsOf(scope, opts.account);
  const yesterday = previousLocalDate();
  const to = opts.to && DATE.test(opts.to) ? (opts.to > yesterday ? yesterday : opts.to) : yesterday;
  const from = opts.from && DATE.test(opts.from) ? opts.from : `${to.slice(0, 7)}-01`;
  if (from > to) throw new BotError(400, "período inválido");
  if ((Date.parse(to) - Date.parse(from)) / 86_400_000 > 400) throw new BotError(400, "período longo demais (máx. ~13 meses)");
  const out = [];
  for (const c of clients) {
    const { data, error } = await supabase.from("ml_client_commerce_daily")
      .select("metric_date,total_revenue,visits,orders,ads_revenue,ads_investment,roas,tacos,ads_organic_revenue,ads_collected_at,ads_audit_data")
      .eq("owner_id", c.owner_id).gte("metric_date", from).lte("metric_date", to).order("metric_date");
    if (error) throw new BotError(500, "falha ao ler as métricas");
    const s = sumCommerceDaily((data || []) as any);
    out.push({
      cliente: c.client_name, periodo: { de: from, ate: to }, dias_com_dado: (data || []).length,
      total: { faturamento: r2(s.revenue), pedidos: s.orders, visitas: s.visits, conversao_pct: r2(s.conversionRate), ticket_medio: s.orders ? r2(s.revenue / s.orders) : null, investimento_ads: r2(s.adsInvestment), receita_ads: r2(s.adsRevenue), roas: r2(s.roas), tacos_pct: r2(s.tacos) },
      por_dia: opts.daily ? (data || []).map((d: any) => ({ dia: d.metric_date, faturamento: r2(d.total_revenue), pedidos: Number(d.orders || 0), visitas: Number(d.visits || 0), investimento_ads: r2(d.ads_investment), roas: r2(d.roas) })) : undefined,
    });
  }
  return { fonte: "painel › métricas diárias (fechadas até ontem; hoje não entra)", resultado: out };
}

/** Tarefas do cliente no ClickUp (ao vivo; se o ClickUp falhar, usa a cópia do painel). */
export async function botTasks(scope: BotScope, opts: { account?: string; status?: string; days?: number; search?: string } = {}) {
  const clients = await clientsOf(scope, opts.account);
  const days = Math.min(Math.max(Number(opts.days) || 45, 1), 180);
  const since = Date.now() - days * 86_400_000;
  const want = ["abertas", "concluidas", "todas"].includes(String(opts.status)) ? String(opts.status) : "todas";
  const term = String(opts.search || "").trim().toLowerCase();
  const out = [];
  for (const c of clients) {
    if (!c.list_id) { out.push({ cliente: c.client_name, erro: "cliente sem pasta no ClickUp" }); continue; }
    let tasks: any[] = [];
    let origem = "ClickUp (ao vivo)";
    try {
      const lists = await ClickUpService.getFolderLists(c.list_id);
      for (const l of lists.slice(0, 6)) {
        for (let page = 0; page < 3; page++) {
          const t = await ClickUpService.getTasksFromList(String(l.id), page, undefined, undefined, undefined, undefined, since);
          tasks.push(...t.map((x: any) => ({ ...x, _list: l.name })));
          if (t.length < 100) break;
        }
      }
    } catch {
      origem = "cópia do painel (ClickUp indisponível agora)";
      const { data: f } = await supabase.from("clickup_folders").select("folder_data").eq("folder_data->>id", c.list_id).maybeSingle();
      const listIds = ((f as any)?.folder_data?.lists || []).map((l: any) => String(l.id));
      const { data } = await supabase.from("clickup_tasks").select("task_data,list_name").in("list_id", listIds.length ? listIds : ["-"]).is("deleted_at", null);
      tasks = (data || []).map((r: any) => ({ ...(r.task_data || {}), _list: r.list_name })).filter((t: any) => Number(t.date_updated || t.date_created || 0) >= since);
    }
    const done = (t: any) => Boolean(t.date_done) || t.status?.type === "closed" || /^(complete|completed|closed|conclu)/i.test(String(t.status?.status || ""));
    let list = tasks.filter((t) => (want === "abertas" ? !done(t) : want === "concluidas" ? done(t) : true));
    if (term) list = list.filter((t) => `${t.name} ${t.description || t.text_content || ""}`.toLowerCase().includes(term));
    list.sort((a, b) => Number(b.date_updated || b.date_created || 0) - Number(a.date_updated || a.date_created || 0));
    const dt = (v: any) => (v ? new Date(Number(v)).toISOString().slice(0, 10) : null);
    out.push({
      cliente: c.client_name, origem, ultimos_dias: days, filtro: want,
      contagem: { total: list.length, abertas: list.filter((t) => !done(t)).length, concluidas: list.filter(done).length },
      tarefas: list.slice(0, 40).map((t) => ({
        nome: t.name, lista: t._list, status: t.status?.status || null, concluida: done(t),
        mlb: (String(t.name || "") + " " + String(t.description || "")).match(/MLB\d{6,}/i)?.[0]?.toUpperCase() || null,
        criada: dt(t.date_created), atualizada: dt(t.date_updated), concluida_em: dt(t.date_done), prazo: dt(t.due_date),
        responsaveis: (t.assignees || []).map((a: any) => a.username).filter(Boolean),
        resumo: String(t.text_content || t.description || "").replace(/\s+/g, " ").slice(0, 300) || null,
      })),
    });
  }
  return { fonte: "ClickUp do cliente", resultado: out };
}

/** Anúncios do cliente guardados no painel (MLB, título, preço, estoque, status, SKU). Serve para achar o MLB pelo nome. */
export async function botListings(scope: BotScope, opts: { account?: string; search?: string; status?: string; limit?: number; order?: string } = {}) {
  const clients = await clientsOf(scope, opts.account);
  const limit = Math.min(Math.max(Number(opts.limit) || 20, 1), 60);
  let q = supabase.from("ml_listings").select("owner_id,item_id,title,price,original_price,available_quantity,status,sku,logistic_type,catalog_listing,permalink,last_synced_at")
    .in("owner_id", clients.map((c) => c.owner_id)).limit(2000);
  if (opts.status) q = q.eq("status", opts.status);
  const { data, error } = await q;
  if (error) throw new BotError(500, "falha ao ler os anúncios do painel");
  const term = String(opts.search || "").trim().toLowerCase();
  let rows = (data || []) as any[];
  if (term) {
    const words = term.split(/\s+/).filter(Boolean);
    rows = rows.filter((r) => { const t = `${r.item_id} ${r.title || ""} ${r.sku || ""}`.toLowerCase(); return words.every((w) => t.includes(w)); });
  }
  const num = (v: any) => Number(v || 0);
  const key = String(opts.order || "");
  if (key === "preco") rows.sort((a, b) => num(b.price) - num(a.price));
  else if (key === "estoque") rows.sort((a, b) => num(a.available_quantity) - num(b.available_quantity));
  const synced = rows.reduce((m: string, r: any) => { const v = String(r.last_synced_at || ""); return v > m ? v : m; }, "");
  return {
    fonte: "painel › Anúncios (cópia sincronizada; para o estado de agora, confirme no Mercado Livre)",
    total_encontrado: rows.length, sincronizado_ate: synced.slice(0, 10) || null,
    anuncios: rows.slice(0, limit).map((r) => ({ mlb: r.item_id, titulo: r.title, preco: r2(r.price), preco_original: r2(r.original_price), estoque: r.available_quantity ?? null, status: r.status ?? null, sku: r.sku ?? null, full: r.logistic_type === "fulfillment", catalogo: r.catalog_listing ?? null, link: r.permalink ?? null })),
  };
}
