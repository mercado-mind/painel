import { Router } from "express";
import crypto from "crypto";
import { BotError, BotScope, botMl, resolveClients } from "../services/whatsappBotService";
import { botGoals, botListings, botMetrics, botPricing, botTasks } from "../services/whatsappBotPainel";

/** Rotas usadas SÓ pela ponte do WhatsApp (wa-relay-claude). Autenticação por segredo compartilhado. */
const router = Router();
router.use((req, res, next) => {
  // Segredo próprio (WHATSAPP_BOT_SECRET) ou, sem ele, derivado da chave da Evolution que painel e ponte já têm.
  const evo = (process.env.EVOLUTION_API_KEY || "").trim();
  const expected = (process.env.WHATSAPP_BOT_SECRET || "").trim() || (evo ? crypto.createHmac("sha256", evo).update("whatsapp-bot-v1").digest("hex") : "");
  if (!expected) return res.status(503).json({ error: "bot não configurado" });
  const got = Buffer.from(String(req.headers["x-bot-secret"] || ""));
  const exp = Buffer.from(expected);
  if (got.length !== exp.length || !crypto.timingSafeEqual(got, exp)) return res.status(401).json({ error: "não autorizado" });
  res.setHeader("Cache-Control", "no-store");
  next();
});

const scopeOf = (b: any): BotScope => ({ mode: b?.mode === "admin" ? "admin" : "grupo", group_jid: b?.group_jid ? String(b.group_jid) : undefined, client: b?.client ? String(b.client) : undefined });
const fail = (res: any, e: any) => e instanceof BotError ? res.status(e.status).json({ error: e.message }) : (console.error("[WA-BOT]", e?.message || e), res.status(500).json({ error: "falha na consulta" }));

/** Cliente(s) do escopo: nome, pasta do ClickUp e conta do Mercado Livre. */
router.post("/context", async (req, res) => {
  try {
    const clients = await resolveClients(scopeOf(req.body));
    return res.json({ clients: clients.map((c) => ({ owner_id: c.owner_id, client_name: c.client_name, clickup_folder_id: c.list_id, ml_user_id: c.ml_user_id })) });
  } catch (e) { return fail(res, e); }
});

/** Consulta ao Mercado Livre com o token do cliente do escopo (somente leitura). */
router.post("/ml", async (req, res) => {
  try {
    const data = await botMl(scopeOf(req.body), String(req.body?.path || ""), req.body?.account ? String(req.body.account) : undefined, req.body?.api_version ? String(req.body.api_version) : undefined);
    console.log(`[WA-BOT] ml ${String(req.body?.path || "").split("?")[0]} ok (${req.body?.mode || "grupo"})`);
    return res.json({ data });
  } catch (e) { return fail(res, e); }
});

/** Dados do painel (uma chamada já traz o resumo pronto). */
const S = (v: any) => (v === undefined || v === null || v === "" ? undefined : String(v));
const painelRoutes: Record<string, (scope: BotScope, b: any) => Promise<any>> = {
  pricing: (sc, b) => botPricing(sc, { account: S(b.account), order: S(b.order), limit: Number(b.limit) || undefined, item: S(b.item) }),
  goals: (sc, b) => botGoals(sc, { account: S(b.account), month: S(b.month) }),
  metrics: (sc, b) => botMetrics(sc, { account: S(b.account), from: S(b.from), to: S(b.to), daily: b.daily === true || b.daily === "true" }),
  tasks: (sc, b) => botTasks(sc, { account: S(b.account), status: S(b.status), days: Number(b.days) || undefined, search: S(b.search) }),
  listings: (sc, b) => botListings(sc, { account: S(b.account), search: S(b.search), status: S(b.status), limit: Number(b.limit) || undefined, order: S(b.order) }),
};
router.post("/painel/:what", async (req, res) => {
  const fn = painelRoutes[req.params.what];
  if (!fn) return res.status(404).json({ error: `fonte desconhecida; use: ${Object.keys(painelRoutes).join(", ")}` });
  try {
    const data = await fn(scopeOf(req.body), req.body || {});
    console.log(`[WA-BOT] painel ${req.params.what} ok (${req.body?.mode || "grupo"})`);
    return res.json(data);
  } catch (e) { return fail(res, e); }
});

export default router;
