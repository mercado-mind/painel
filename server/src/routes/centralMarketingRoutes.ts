import { Router } from "express";
import { authenticateUser, AuthenticatedRequest } from "../middlewares/authMiddleware";
import { requireAdmin } from "../middlewares/requireAdmin";
import { alertas, aprovarCard, candidatosPago, instagramHoje, listCards, localDay, METAS, metricas, porFormato } from "../services/centralMarketingService";

const router = Router();
router.use(authenticateUser);
router.use((req, res, next) => requireAdmin(req as AuthenticatedRequest, res, next));
router.use((_req, res, next) => { res.setHeader("Cache-Control", "private, no-store"); next(); });

const isDay = (v: unknown) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);

router.get("/hoje", async (_req, res) => {
  try {
    const hoje = localDay(Date.now());
    const [cards, ig] = await Promise.all([listCards(hoje, 1), instagramHoje(hoje)]);
    res.json({ dia: hoje, metas: METAS, cards, instagram: ig, alertas: alertas(cards, ig) });
  } catch (e: any) { res.status(503).json({ error: e.message || "Não foi possível ler a Central agora." }); }
});

router.get("/semana", async (req, res) => {
  try {
    const de = isDay(req.query.de) ? String(req.query.de) : localDay(Date.now());
    const dias = Math.min(31, Math.max(1, Number(req.query.dias) || 7));
    res.json({ de, dias, cards: await listCards(de, dias) });
  } catch (e: any) { res.status(503).json({ error: e.message || "Não foi possível ler o calendário agora." }); }
});

router.get("/aprovar", async (_req, res) => {
  try {
    const hoje = localDay(Date.now());
    const cards = await listCards(hoje, 14);
    res.json({ cards: cards.filter((c) => c.state === "revisao") });
  } catch (e: any) { res.status(503).json({ error: e.message || "Não foi possível ler a fila de aprovação." }); }
});

router.post("/aprovar/:id", async (req, res) => {
  try { await aprovarCard(req.params.id); res.json({ ok: true }); }
  catch (e: any) { res.status(400).json({ error: e.message || "Não foi possível aprovar." }); }
});

router.get("/metricas", async (_req, res) => {
  try { const m = await metricas(); res.json({ ...m, formatos: porFormato(m.posts), candidatos: candidatosPago(m.posts) }); }
  catch (e: any) { res.status(503).json({ error: e.message || "Não foi possível ler as métricas." }); }
});

router.get("/producao", async (_req, res) => {
  try {
    const hoje = localDay(Date.now()), de = localDay(Date.now() - 7 * 86_400_000);
    const [cards, m] = await Promise.all([listCards(de, 22), metricas()]);
    const semana = Date.now() - 7 * 86_400_000;
    res.json({ hoje, cards: cards.filter((c) => c.formato === "reel"), reelsSemana: m.posts.filter((p) => p.tipo === "reel" && Date.parse(p.data) > semana).length, metaSemana: METAS.reels * 7 });
  } catch (e: any) { res.status(503).json({ error: e.message || "Não foi possível ler a produção." }); }
});

export default router;
