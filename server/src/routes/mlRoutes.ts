import { Router, Request, Response } from "express";
import { timingSafeEqual } from "crypto";
import { logStructuredEvent } from "../utils/logger";
import { MLListingController } from "../controllers/mlListingController";
import { MLAccountController } from "../controllers/mlAccountController";
import { MLSkuController } from "../controllers/mlSkuController";
import { MLPriceController } from "../controllers/mlPriceController";
import { MLMetricsController } from "../controllers/mlMetricsController";
import { MLRobotController } from "../controllers/mlRobotController";
import { MLPromotionController } from "../controllers/mlPromotionController";
import { MLSizeGridController } from "../controllers/mlSizeGridController";
import { MLCampaignController } from "../controllers/mlCampaignController";
import { authenticateUser, AuthenticatedRequest } from "../middlewares/authMiddleware";
import { syncLimiter, listingsSyncLimiter, refreshLimiter } from "../middlewares/rateLimiter";
import multer from "multer";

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
// Legado: o robô diário roda pelo GitHub Actions (robot.yml).
// Protegidas por CRON_SECRET; sem a variável configurada, as rotas ficam fechadas.
// ============================================
const isValidCronSecret = (req: Request): boolean => {
    const cronSecret = process.env.CRON_SECRET;
    if (!cronSecret) return false;

    const headerSecret = req.header("x-cron-secret");
    const querySecret = typeof req.query.secret === "string" ? req.query.secret : undefined;
    const provided = headerSecret || querySecret;
    if (!provided) return false;

    const expected = Buffer.from(cronSecret);
    const received = Buffer.from(provided);
    return expected.length === received.length && timingSafeEqual(expected, received);
};

const guardRobotScan = (req: Request, res: Response): boolean => {
    if (!process.env.CRON_SECRET) {
        res.status(503).json({ error: "Robot scan disabled" });
        return false;
    }
    if (!isValidCronSecret(req)) {
        res.status(401).json({ error: "Unauthorized" });
        return false;
    }
    void logStructuredEvent("warn", "Rota legada do robô acionada", {
        event_type: "legacy_robot_scan",
        source_route: req.path,
        secret_via: req.header("x-cron-secret") ? "header" : "query",
    });
    return true;
};

router.get("/robot/scan", (req, res) => {
    if (!guardRobotScan(req, res)) return;
    return robotController.scanAll(req, res);
});

router.get("/robot/scan/:ownerId", (req, res) => {
    if (!guardRobotScan(req, res)) return;
    return robotController.scanSingle(req, res);
});

// ============================================
// Todas as rotas abaixo requerem autenticação
// ============================================
router.use(authenticateUser);

// Alertas do robô (precisa de auth pois é do frontend do cliente)
router.get("/robot/alerts", (req, res) => robotController.getAlerts(req, res));
router.patch("/robot/alerts/:id", (req, res) => robotController.markAlertRead(req, res));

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
