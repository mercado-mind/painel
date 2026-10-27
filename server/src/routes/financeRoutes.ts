import { Router } from "express";
import { authenticateUser, AuthenticatedRequest } from "../middlewares/authMiddleware";
import { requireAdmin } from "../middlewares/requireAdmin";
import { FinanceService, FinanceTablesMissingError } from "../services/financeService";
import { ContractsTablesMissingError } from "../services/contractsService";

const router = Router();

// Central · Financeiro: autenticado E admin ativo (403 para os demais).
router.use(authenticateUser);
router.use((req, res, next) => requireAdmin(req as AuthenticatedRequest, res, next));

router.get("/overview", async (req, res) => {
    try {
        return res.json(await FinanceService.overview({ month: req.query.month as string, regime: req.query.regime as string }));
    } catch (error: any) {
        if (error instanceof FinanceTablesMissingError || error instanceof ContractsTablesMissingError) return res.status(409).json({ error: error.message, needsMigration: true });
        console.error("[Finance] Erro na visão:", error?.message || error);
        return res.status(500).json({ error: "Erro ao carregar o financeiro" });
    }
});

export default router;
