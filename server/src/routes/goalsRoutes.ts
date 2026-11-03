import { Router } from "express";
import { authenticateUser, AuthenticatedRequest } from "../middlewares/authMiddleware";
import { requireAdmin } from "../middlewares/requireAdmin";
import { GoalsService, GoalsTablesMissingError } from "../services/goalsService";

/** Aba Meta e Configurações › Meta (somente admin). */
const router = Router();
router.use(authenticateUser);
router.use((req, res, next) => requireAdmin(req as AuthenticatedRequest, res, next));
router.use((_req, res, next) => { res.setHeader("Cache-Control", "private, no-store"); next(); });

const wrap = (label: string, fn: (req: any) => Promise<any>) => async (req: any, res: any) => {
    try {
        const result = await fn(req);
        return result?.errors ? res.status(400).json({ error: result.errors.join(" ") }) : res.json(result);
    } catch (error: any) {
        if (error instanceof GoalsTablesMissingError) return res.status(409).json({ error: error.message, needsMigration: true });
        console.error(`[Meta] ${label}:`, error?.message || error);
        return res.status(500).json({ error: `Erro: ${label}` });
    }
};

router.get("/overview", wrap("carregar a meta", (req) => GoalsService.overview(req.query.month)));
router.get("/settings", wrap("carregar as metas", () => GoalsService.settings()));
router.put("/settings/month/:month", wrap("salvar a meta", (req) => GoalsService.saveMonth(String(req.params.month), req.body, req.user?.email || null)));
router.delete("/settings/month/:month", wrap("excluir a meta", (req) => GoalsService.deleteMonth(String(req.params.month), req.user?.email || null)));
router.put("/settings/stages", wrap("salvar as etapas", (req) => GoalsService.saveStages(req.body)));

export default router;
