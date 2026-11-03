import { Router } from "express";
import { authenticateUser, AuthenticatedRequest } from "../middlewares/authMiddleware";
import { canSeeGoals, goalsViewOf, requireAdmin } from "../middlewares/requireAdmin";
import { GoalsService, GoalsTablesMissingError } from "../services/goalsService";
import { DelayTablesMissingError, OperationalDelayService } from "../services/operationalDelayService";

/**
 * Aba Meta: admin, funcionário e quem tem Meta, Marketing ou Comercial nos acessos (cada um vê só os blocos dele).
 * Configurações › Meta e "Aprovar Tarefas": só admin.
 */
const router = Router();
router.use(authenticateUser);
router.use((req, res, next) => (canSeeGoals((req as AuthenticatedRequest).user) ? next() : res.status(403).json({ error: "Sem acesso a esta área" })));
const adminOnly = (req: any, res: any, next: any) => requireAdmin(req as AuthenticatedRequest, res, next);
router.use((_req, res, next) => { res.setHeader("Cache-Control", "private, no-store"); next(); });

const wrap = (label: string, fn: (req: any) => Promise<any>) => async (req: any, res: any) => {
    try {
        const result = await fn(req);
        return result?.errors ? res.status(400).json({ error: result.errors.join(" ") }) : res.json(result);
    } catch (error: any) {
        if (error instanceof GoalsTablesMissingError || error instanceof DelayTablesMissingError) return res.status(409).json({ error: error.message, needsMigration: true });
        console.error(`[Meta] ${label}:`, error?.message || error);
        return res.status(500).json({ error: `Erro: ${label}` });
    }
};

router.get("/overview", wrap("carregar a meta", (req) => GoalsService.overview(req.query.month, goalsViewOf(req.user))));
router.post("/refresh", async (req, res) => {
    try {
        const r: any = await GoalsService.refresh(req.body?.month);
        if (r?.tooSoon) return res.status(429).json({ error: "Atualização recente. Tente de novo em 1 minuto." });
        if (r?.errors) return res.status(400).json({ error: r.errors.join(" ") });
        return res.json(r);
    } catch (error: any) {
        console.error("[Meta] atualizar:", error?.message || error);
        return res.status(503).json({ error: "Não foi possível atualizar agora. Os dados já salvos continuam valendo." });
    }
});
router.get("/settings", adminOnly, wrap("carregar as metas", () => GoalsService.settings()));
router.put("/settings/month/:month", adminOnly, wrap("salvar a meta", (req) => GoalsService.saveMonth(String(req.params.month), req.body, req.user?.email || null)));
router.delete("/settings/month/:month", adminOnly, wrap("excluir a meta", (req) => GoalsService.deleteMonth(String(req.params.month), req.user?.email || null)));
router.put("/settings/stages", adminOnly, wrap("salvar as etapas", (req) => GoalsService.saveStages(req.body)));
// Time operacional da meta de atraso.
router.get("/settings/team", adminOnly, wrap("carregar o time", async () => ({ team: await OperationalDelayService.team(), members: await OperationalDelayService.knownMembers() })));
router.put("/settings/team", adminOnly, wrap("salvar o time", (req) => OperationalDelayService.saveTeam(req.body)));
// Gestão operacional › Aprovar Tarefas: adiamentos feitos depois de vencer.
router.get("/due-changes", adminOnly, wrap("carregar as mudanças de vencimento", (req) => OperationalDelayService.listChanges(req.query.status)));
router.post("/due-changes/:id/decision", adminOnly, wrap("salvar a decisão", (req) => OperationalDelayService.decide(req.params.id, req.body, req.user?.email || null)));

export default router;
