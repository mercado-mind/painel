import { Router } from "express";
import { authenticateUser, AuthenticatedRequest } from "../middlewares/authMiddleware";
import { GoalError, cleanGoal, goalProgress, listGoals, saveGoal } from "../services/clientGoalsService";

/** Metas por cliente (Controle Operacional). Só o time. */
const router = Router();
router.use(authenticateUser);
router.use((req, res, next) => {
  const user = (req as AuthenticatedRequest).user;
  return user?.isActive && (user.role === "funcionario" || user.role === "admin") ? next() : res.status(403).json({ error: "Acesso exclusivo para o time" });
});
const run = (fn: (req: any) => Promise<unknown>) => async (req: any, res: any) => {
  try { res.setHeader("Cache-Control", "no-store"); return res.json(await fn(req)); }
  catch (e: any) {
    if (e instanceof GoalError) return res.status(e.status).json({ error: e.message });
    console.error("[Metas]", e?.message || e);
    return res.status(500).json({ error: "Erro ao processar as metas." });
  }
};
router.get("/", run(async () => ({ goals: await listGoals() })));
router.put("/:ownerId", run(async (req) => {
  const goal = cleanGoal(req.body);
  await saveGoal(String(req.params.ownerId), goal, (req as AuthenticatedRequest).user?.email || "time");
  return { ok: true, goal };
}));
router.get("/:ownerId/progress", run((req) => goalProgress(String(req.params.ownerId), req.query.month ? String(req.query.month) : undefined)));
export default router;
