import { Router } from "express";
import { authenticateUser, AuthenticatedRequest } from "../middlewares/authMiddleware";
import { requireAdmin } from "../middlewares/requireAdmin";
import { FinanceService, FinanceTablesMissingError } from "../services/financeService";
import { ContractsService, ContractsTablesMissingError } from "../services/contractsService";

const router = Router();

// Central · Financeiro: autenticado E admin ativo (403 para os demais).
router.use(authenticateUser);
router.use((req, res, next) => requireAdmin(req as AuthenticatedRequest, res, next));

router.get("/overview", async (req, res) => {
    try {
        return res.json(await FinanceService.overview({ month: req.query.month as string }));
    } catch (error: any) {
        if (error instanceof FinanceTablesMissingError || error instanceof ContractsTablesMissingError) return res.status(409).json({ error: error.message, needsMigration: true });
        console.error("[Finance] Erro na visão:", error?.message || error);
        return res.status(500).json({ error: "Erro ao carregar o financeiro" });
    }
});

const send = (res: any, result: any) => (result?.errors ? res.status(400).json({ error: result.errors.join(" ") }) : res.json(result));
const wrap = (label: string, fn: (req: any) => Promise<any>) => async (req: any, res: any) => {
    try { return send(res, await fn(req)); }
    catch (error: any) {
        if (error instanceof FinanceTablesMissingError) return res.status(409).json({ error: error.message, needsMigration: true });
        console.error(`[Finance] ${label}:`, error?.message || error);
        return res.status(500).json({ error: `Erro: ${label}` });
    }
};

router.put("/payments/:id", wrap("editar lançamento", (req) => FinanceService.updatePayment(String(req.params.id), req.body)));
router.delete("/fixed-costs/:id", wrap("excluir custo", (req) => FinanceService.deleteFixedCost(String(req.params.id))));
router.delete("/one-off/:id", wrap("excluir gasto", (req) => FinanceService.deleteOneOff(String(req.params.id), req.query.all === "1")));
router.put("/entries/:id", wrap("editar entrada", (req) => FinanceService.updateEntry(String(req.params.id), req.body)));
router.delete("/entries/:id", wrap("excluir entrada", (req) => FinanceService.deleteEntry(String(req.params.id))));
router.post("/payments/:id/unpay", wrap("voltar para pendente", (req) => FinanceService.unpay(String(req.params.id))));
router.get("/settings", wrap("configurações", () => FinanceService.settings()));
router.post("/settings/tax-rate", wrap("salvar imposto", (req) => FinanceService.saveTaxRate(req.body, req.user?.email || null)));
router.put("/settings/tax-rate/:id", wrap("editar imposto", (req) => FinanceService.updateTaxRate(String(req.params.id), req.body, req.user?.email || null)));
router.delete("/settings/tax-rate/:id", wrap("excluir imposto", (req) => FinanceService.deleteTaxRate(String(req.params.id), req.user?.email || null)));
router.get("/entries", wrap("entradas", (req) => FinanceService.entries(req.query.month)));
router.post("/entries", wrap("salvar entrada", (req) => FinanceService.createEntry({ ...req.body, createdBy: req.user?.email || null })));
router.get("/central", wrap("central", (req) => FinanceService.central(req.query.month)));
router.get("/payments", wrap("pagamentos", (req) => FinanceService.payments(req.query.month)));
router.post("/payments/:id/pay", wrap("dar baixa", (req) => FinanceService.pay(String(req.params.id), req.body)));
router.get("/costs", wrap("custos", (req) => FinanceService.costs(req.query.month)));
router.post("/fixed-costs", wrap("salvar custo fixo", (req) => FinanceService.saveFixedCost(req.body)));
router.put("/fixed-costs/:id", wrap("salvar custo fixo", (req) => FinanceService.saveFixedCost(req.body, String(req.params.id))));
router.post("/one-off", wrap("salvar gasto avulso", (req) => FinanceService.saveOneOff(req.body)));
router.put("/one-off/:id", wrap("salvar gasto avulso", (req) => FinanceService.saveOneOff(req.body, String(req.params.id))));
router.get("/cards", wrap("cartões", (req) => FinanceService.cards(req.query.month)));
router.get("/payment-methods", wrap("formas de pagamento", () => FinanceService.paymentMethods()));
router.post("/cards", wrap("salvar cartão", (req) => FinanceService.saveCard(req.body)));
router.put("/cards/:id", wrap("salvar cartão", (req) => FinanceService.saveCard(req.body, String(req.params.id))));
router.post("/cards/:id/pay-invoice", wrap("dar baixa na fatura", (req) => FinanceService.payInvoice(String(req.params.id), req.body)));

// Sincronizar Asaas agora (somente leitura no Asaas; grava recebimentos no painel).
router.post("/asaas-sync", async (_req, res) => {
    if (!process.env.ASAAS_API_KEY?.trim()) return res.status(400).json({ error: "ASAAS_API_KEY não está configurada neste ambiente." });
    const day = new Date(Date.now() - 3 * 3_600_000);
    const from = new Date(day.getTime() - 120 * 86_400_000).toISOString().slice(0, 10);
    const to = new Date(day.getTime() + 180 * 86_400_000).toISOString().slice(0, 10);
    try {
        const result = await ContractsService.syncAsaas({ from, to });
        return res.json({ ...result, from, to });
    } catch (error: any) {
        const status = error?.response?.status;
        const detail = status === 401 ? "Chave do Asaas recusada (401): confira se é a chave de produção e se está completa." : status ? `Asaas respondeu HTTP ${status}` : error?.message;
        console.error("[Finance] Falha no sync do Asaas:", detail);
        return res.status(502).json({ error: detail || "Falha ao ler o Asaas" });
    }
});

export default router;
