import { Router } from "express";
import { authenticateUser, AuthenticatedRequest } from "../middlewares/authMiddleware";
import { ClientEvolutionService, EvolutionError } from "../services/clientEvolutionService";

/** Evolução do cliente (antes × agora). Por enquanto só o time vê. */
const router = Router();
router.use(authenticateUser);
router.use((req, res, next) => {
    const user = (req as AuthenticatedRequest).user;
    return user?.isActive && (user.role === "funcionario" || user.role === "admin") ? next() : res.status(403).json({ error: "Acesso exclusivo para o time" });
});
const run = (label: string, fn: (req: any) => Promise<unknown>) => async (req: any, res: any) => {
    try {
        res.setHeader("Cache-Control", "no-store");
        return res.json(await fn(req));
    } catch (error: any) {
        if (error instanceof EvolutionError) return res.status(error.status).json({ error: error.message });
        if (/relation .*client_evolution_baselines.* does not exist|schema cache/i.test(String(error?.message))) {
            return res.status(409).json({ error: "A tabela da evolução ainda não foi criada neste banco." });
        }
        console.error(`[Evolução] ${label}:`, error?.message || error);
        return res.status(500).json({ error: `Não foi possível ${label}.` });
    }
};
router.get("/clientes", run("carregar os clientes", () => ClientEvolutionService.clients()));
router.get("/clientes/:ownerId", run("carregar a evolução", (req) => ClientEvolutionService.view(String(req.params.ownerId), { baseFrom: req.query.baseFrom, baseTo: req.query.baseTo, compareFrom: req.query.compareFrom, compareTo: req.query.compareTo })));
export default router;
