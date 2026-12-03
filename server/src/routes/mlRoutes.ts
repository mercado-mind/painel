import { Router } from "express";
import { MLListingController } from "../controllers/mlListingController";
import { MLAccountController } from "../controllers/mlAccountController";
import { MLSkuController } from "../controllers/mlSkuController";
import { MLPriceController } from "../controllers/mlPriceController";
import { MLMetricsController } from "../controllers/mlMetricsController";
import { MLRobotController } from "../controllers/mlRobotController";
import { MLPromotionController } from "../controllers/mlPromotionController";
import { MLSizeGridController } from "../controllers/mlSizeGridController";
import { MLCampaignController } from "../controllers/mlCampaignController";
import { agentKeyAuth, agentGlobalLimiter, agentOwnerLimiter, getAgentAds } from "../controllers/agentAdsController";
import { authenticateUser, AuthenticatedRequest } from "../middlewares/authMiddleware";
import { syncLimiter, listingsSyncLimiter, refreshLimiter } from "../middlewares/rateLimiter";
import multer from "multer";
import { resolvePublicidadeOwner, dailyTasks, alertsPage, setTaskDone, accountSettings, updateAccountSettings } from "../services/clientRobotService";

const upload = multer({
    limits: { fileSize: 4.5 * 1024 * 1024 }
});

const router = Router();
const listingController = new MLListingController();
const accountController = new MLAccountController();
const skuController = new MLSkuController();
const priceController = new MLPriceController();
const metricsController = new MLMetricsController();
const robotController = new MLRobotController();
const promotionController = new MLPromotionController();
const sizeGridController = new MLSizeGridController();
const campaignController = new MLCampaignController();

// ============================================
// Rotas do Robô (SEM autenticação de usuário)
// Protegidas por CRON_SECRET para uso do cron-job.org
// ============================================
router.get("/robot/scan", (req, res) => {
    const secret = req.query.secret;
    const cronSecret = process.env.CRON_SECRET || 'mercadomind-robot-2026';
    if (secret !== cronSecret) {
        return res.status(401).json({ error: "Unauthorized" });
    }
    return robotController.scanAll(req, res);
});

router.get("/robot/scan/:ownerId", (req, res) => {
    const secret = req.query.secret;
    const cronSecret = process.env.CRON_SECRET || 'mercadomind-robot-2026';
    if (secret !== cronSecret) {
        return res.status(401).json({ error: "Unauthorized" });
    }
    return robotController.scanSingle(req, res);
});

// ============================================
// Leitura de anúncios para o Agente de Publicidade (SOMENTE LEITURA)
// Chave própria (AGENT_READ_KEY, header x-agent-key). Sem a variável, responde 503.
// ============================================
router.get("/agent/ads", refreshLimiter, agentKeyAuth, agentGlobalLimiter, agentOwnerLimiter, getAgentAds);

// ============================================
// Todas as rotas abaixo requerem autenticação
// ============================================
router.use(authenticateUser);

// Alertas do robô (precisa de auth pois é do frontend do cliente)
router.get("/robot/alerts", (req, res) => robotController.getAlerts(req, res));
router.patch("/robot/alerts/:id", (req, res) => robotController.markAlertRead(req, res));

// Cliente de Publicidade: tarefas diárias do robô e configuração da conta.
const clientRobot = (fn: (ownerId: string, req: any) => Promise<any>) => async (req: any, res: any) => {
    try {
        const { ownerId } = await resolvePublicidadeOwner(req.user?.id, req.query.ownerId || req.body?.ownerId);
        res.json(await fn(ownerId, req));
    } catch (err: any) {
        if (!err?.status) console.error("[ClientRobot]", err?.message || err);
        res.status(err?.status || 500).json({ error: err?.status ? err.message : "Erro ao carregar o robô." });
    }
};
const actorOf = (req: any) => String(req.user?.email || req.user?.id || "cliente");
router.get("/robot/daily-tasks", clientRobot((ownerId) => dailyTasks(ownerId)));
router.get("/robot/alerts-page", clientRobot((ownerId, req) => alertsPage(ownerId, req.query)));
router.patch("/robot/daily-tasks", clientRobot((ownerId, req) => setTaskDone(ownerId, req.body, actorOf(req))));
router.get("/robot/account-settings", clientRobot((ownerId) => accountSettings(ownerId)));
router.patch("/robot/account-settings", clientRobot((ownerId, req) => updateAccountSettings(ownerId, req.body, actorOf(req))));

// Rota de Métricas
router.get("/metrics", refreshLimiter, (req, res) => metricsController.getMetrics(req as AuthenticatedRequest, res));
router.post("/metrics/refresh", refreshLimiter, (req, res) => metricsController.requestMetricsRefresh(req as AuthenticatedRequest, res));
router.get("/metrics/jobs/:jobId", (req, res) => metricsController.getMetricsRefreshJob(req as AuthenticatedRequest, res));
router.get("/metrics/ads", refreshLimiter, (req, res) => metricsController.getAdsMetrics(req as AuthenticatedRequest, res));
router.get("/metrics/abc-export", refreshLimiter, (req, res) => metricsController.exportABC(req as AuthenticatedRequest, res));
router.get("/metrics/campaigns", refreshLimiter, (req, res) => metricsController.getCampaigns(req as AuthenticatedRequest, res));
router.post("/metrics/campaigns", syncLimiter, (req, res) => campaignController.create(req as AuthenticatedRequest, res));
router.put("/metrics/campaigns/:campaignId", syncLimiter, (req, res) => campaignController.update(req as AuthenticatedRequest, res));
router.put("/metrics/campaigns/:campaignId/ad-groups", syncLimiter, (req, res) => campaignController.addAdGroups(req as AuthenticatedRequest, res));
router.delete("/metrics/campaigns/:campaignId/ad-groups", syncLimiter, (req, res) => campaignController.removeAdGroups(req as AuthenticatedRequest, res));

// Rotas de Listings
router.get("/listings", (req, res) => {
    // Se estiver sincronizando, aplica syncLimiter
    if (req.query.sync === 'true') {
        return listingsSyncLimiter(req, res, () => listingController.getListings(req as AuthenticatedRequest, res));
    }
    return refreshLimiter(req, res, () => listingController.getListings(req as AuthenticatedRequest, res));
});
router.post("/listings/duplicate", (req, res) => listingController.duplicateItem(req as AuthenticatedRequest, res));
router.post("/listings/create-zero", (req, res) => listingController.createItemFromZero(req as AuthenticatedRequest, res));
router.get("/drafts", (req, res) => listingController.getDrafts(req as AuthenticatedRequest, res));
router.put("/drafts/:id", (req, res) => listingController.updateDraft(req as AuthenticatedRequest, res));
router.delete("/drafts/:id", (req, res) => listingController.deleteDraft(req as AuthenticatedRequest, res));
router.post("/drafts/import", (req, res) => listingController.importDraft(req as AuthenticatedRequest, res));
router.post("/pictures/upload", upload.single("file"), (req, res) => listingController.uploadPicture(req as AuthenticatedRequest, res));
router.get("/category-attributes", (req, res) => listingController.getCategoryAttributes(req as AuthenticatedRequest, res));
router.post("/category-attributes", (req, res) => listingController.getCategoryAttributes(req as AuthenticatedRequest, res));
router.get("/predict-category", (req, res) => listingController.predictCategory(req as AuthenticatedRequest, res));
router.post("/predict-category", (req, res) => listingController.predictCategory(req as AuthenticatedRequest, res));
router.get("/categories", (req, res) => listingController.getRootCategories(req as AuthenticatedRequest, res));
router.get("/categories/:id", (req, res) => listingController.getCategory(req as AuthenticatedRequest, res));
router.get("/size-grids", (req, res) => sizeGridController.getUserSizeGrids(req as AuthenticatedRequest, res));
router.post("/size-grids", (req, res) => sizeGridController.getUserSizeGrids(req as AuthenticatedRequest, res));
router.get("/size-grids/:chartId", (req, res) => sizeGridController.getSizeGridDetails(req as AuthenticatedRequest, res));
router.get("/listings/details/:itemId", (req, res) => listingController.getItemDetails(req as AuthenticatedRequest, res));
router.get("/listings/performance/:itemId", (req, res) => listingController.getItemPerformance(req as AuthenticatedRequest, res));
router.get("/listings/experience/:itemId", (req, res) => listingController.getItemExperience(req as AuthenticatedRequest, res));
router.get("/sync-status", (req, res) => listingController.getSyncStatus(req as AuthenticatedRequest, res));
router.get("/listings/health/cache", (req, res) => listingController.getHealthCache(req as AuthenticatedRequest, res));
router.put("/listings/:itemId", (req, res) => listingController.editItem(req as AuthenticatedRequest, res));
router.get("/listings/:itemId", (req, res) => listingController.getItemDetails(req as AuthenticatedRequest, res));
router.get("/charts/technical-sheet", (req, res) => listingController.getChartTechnicalSheet(req as AuthenticatedRequest, res));
router.post("/charts/technical-sheet", (req, res) => listingController.getChartTechnicalSheet(req as AuthenticatedRequest, res));
router.post("/charts", (req, res) => listingController.createSizeChart(req as AuthenticatedRequest, res));
router.get("/test-route", (req, res) => res.json({ status: "OK", controller: !!listingController }));

// Rotas de Pricing
router.get("/pricing", refreshLimiter, (req, res) => listingController.getPricing(req as AuthenticatedRequest, res));
router.post("/pricing", (req, res) => listingController.upsertPricing(req as AuthenticatedRequest, res));

// Rotas de SKU
router.get("/sku/search", (req, res) => skuController.searchBySku(req as AuthenticatedRequest, res));

// Rotas de Preços
router.get("/price/:itemId", (req, res) => priceController.getItemPrice(req as AuthenticatedRequest, res));
router.post("/prices/batch", syncLimiter, (req, res) => priceController.getBatchPrices(req as AuthenticatedRequest, res));
router.post("/prices/bulk-process", syncLimiter, (req, res) => priceController.processBulkPricing(req as AuthenticatedRequest, res));
router.post("/prices/bulk-import", (req, res) => priceController.createBulkPricingImport(req as AuthenticatedRequest, res));
router.get("/prices/bulk-import/:jobId", (req, res) => priceController.getBulkPricingImport(req as AuthenticatedRequest, res));
router.post("/prices/calculate", (req, res) => priceController.calculatePricing(req as AuthenticatedRequest, res));
router.post("/prices/recalculate-all", (req, res) => priceController.recalculateAll(req as AuthenticatedRequest, res));

// Rotas de Contas
router.get("/accounts", refreshLimiter, (req, res) => accountController.getAllAccounts(req as AuthenticatedRequest, res));
router.get("/accounts/:owner_id/shipping-modes", (req, res) => accountController.getShippingModes(req as AuthenticatedRequest, res));
router.post("/disconnect", (req, res) => accountController.disconnectAccount(req as AuthenticatedRequest, res));

// Rotas de Promoções
router.get("/promotions", (req, res) => promotionController.getPromotions(req as AuthenticatedRequest, res));
router.get("/promotions/:id/items", (req, res) => promotionController.getPromotionItems(req as AuthenticatedRequest, res));
router.post("/promotions/transfer/analyze", (req, res) => promotionController.analyzeTransfer(req as AuthenticatedRequest, res));
router.post("/promotions/transfer", (req, res) => promotionController.transferItems(req as AuthenticatedRequest, res));
router.get("/promotions/transfer/jobs/:jobId", (req, res) => promotionController.getTransferJob(req as AuthenticatedRequest, res));
router.get("/promotions/transfer/history", (req, res) => promotionController.getTransferHistory(req as AuthenticatedRequest, res));

export default router;
