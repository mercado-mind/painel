import { Router } from "express";
import { authenticateUser, AuthenticatedRequest } from "../middlewares/authMiddleware";
import { requireAdmin } from "../middlewares/requireAdmin";
import { ContractsService, ContractsTablesMissingError } from "../services/contractsService";

const router = Router();

// Central · Contratos: autenticado E admin ativo (403 para os demais).
router.use(authenticateUser);
router.use((req, res, next) => requireAdmin(req as AuthenticatedRequest, res, next));

router.get("/overview", async (_req, res) => {
    try {
        return res.json(await ContractsService.overview());
    } catch (error: any) {
        if (error instanceof ContractsTablesMissingError) return res.status(409).json({ error: error.message, needsMigration: true });
        console.error("[Contracts] Erro ao montar a visão:", error?.message || error);
        return res.status(500).json({ error: "Erro ao carregar os contratos" });
    }
});

// Sincronização somente leitura com o Asaas (GET clientes e cobranças). dryRun=1 não grava.
router.post("/sync-asaas", async (req, res) => {
    const from = String(req.body?.from || "");
    const to = String(req.body?.to || "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) return res.status(400).json({ error: "Informe from e to (AAAA-MM-DD)." });
    try {
        return res.json(await ContractsService.syncAsaas({ from, to }, { dryRun: req.body?.dryRun === true || req.query.dryRun === "1" }));
    } catch (error: any) {
        console.error("[Contracts] Falha no sync do Asaas:", error?.response?.status || error?.message);
        return res.status(502).json({ error: "Falha ao ler o Asaas" });
    }
});

export default router;
