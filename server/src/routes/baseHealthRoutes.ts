import { Router } from "express";
import { authenticateUser, AuthenticatedRequest } from "../middlewares/authMiddleware";
import { requireAdmin } from "../middlewares/requireAdmin";
import { loadBaseHealth } from "../services/baseHealthService";

/** Saúde da base (LTV, churn, saída por mês de casa): só admin. */
const router = Router();
router.use(authenticateUser);
router.use((req, res, next) => requireAdmin(req as AuthenticatedRequest, res, next));

router.get("/", async (_req, res) => {
    try { return res.json(await loadBaseHealth()); }
    catch (error: any) {
        console.error("[BaseHealth]", error?.message || error);
        return res.status(500).json({ error: "Não foi possível calcular a saúde da base." });
    }
});

export default router;
