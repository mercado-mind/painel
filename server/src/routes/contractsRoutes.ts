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

router.get("/screen", async (_req, res) => {
    try {
        return res.json(await ContractsService.screen());
    } catch (error: any) {
        if (error instanceof ContractsTablesMissingError) return res.status(409).json({ error: error.message, needsMigration: true });
        console.error("[Contracts] Erro na tela:", error?.message || error);
        return res.status(500).json({ error: "Erro ao carregar os contratos" });
    }
});

const who = (req: any) => req.user?.email || null;
const send = (res: any, result: any) => (result?.errors ? res.status(400).json({ error: result.errors.join(" ") }) : res.json(result));

router.post("/", async (req, res) => {
    try { return send(res, await ContractsService.save(req.body, who(req))); }
    catch (error: any) { console.error("[Contracts] Erro ao cadastrar:", error?.message); return res.status(500).json({ error: "Erro ao salvar o contrato" }); }
});
router.put("/:id", async (req, res) => {
    try { return send(res, await ContractsService.save(req.body, who(req), String(req.params.id))); }
    catch (error: any) { console.error("[Contracts] Erro ao editar:", error?.message); return res.status(500).json({ error: "Erro ao salvar o contrato" }); }
});
router.post("/:id/cancel", async (req, res) => {
    try { return send(res, await ContractsService.cancel(String(req.params.id), req.body)); }
    catch (error: any) { console.error("[Contracts] Erro ao cancelar:", error?.message); return res.status(500).json({ error: "Erro ao cancelar o contrato" }); }
});

router.delete("/:id", async (req, res) => {
    try { return send(res, await ContractsService.remove(String(req.params.id), who(req))); }
    catch (error: any) { console.error("[Contracts] Erro ao excluir:", error?.message); return res.status(500).json({ error: "Erro ao excluir o contrato" }); }
});

router.post("/:id/renewal-outcome", async (req, res) => {
    try { return send(res, await ContractsService.setRenewalOutcome(String(req.params.id), req.body)); }
    catch (error: any) { console.error("[Contracts] Erro no desfecho da renovação:", error?.message); return res.status(500).json({ error: "Erro ao salvar" }); }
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
