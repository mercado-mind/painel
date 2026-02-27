import { Router } from "express";
import { MLListingController } from "../controllers/mlListingController";
import { MLAccountController } from "../controllers/mlAccountController";
import { MLSkuController } from "../controllers/mlSkuController";
import { MLPriceController } from "../controllers/mlPriceController";
import { MLMetricsController } from "../controllers/mlMetricsController";
import { authenticateUser, AuthenticatedRequest } from "../middlewares/authMiddleware";

const router = Router();
const listingController = new MLListingController();
const accountController = new MLAccountController();
const skuController = new MLSkuController();
const priceController = new MLPriceController();
const metricsController = new MLMetricsController();

// Todas as rotas abaixo requerem autenticação
router.use(authenticateUser);

// Rota de Métricas
router.get("/metrics", (req, res) => metricsController.getMetrics(req as AuthenticatedRequest, res));
router.get("/metrics/ads", (req, res) => metricsController.getAdsMetrics(req as AuthenticatedRequest, res));

// Rotas de Listings
// GET /api/ml/listings
router.get("/listings", (req, res) => listingController.getListings(req as AuthenticatedRequest, res));

// POST /api/ml/listings/duplicate
router.post("/listings/duplicate", (req, res) => listingController.duplicateItem(req as AuthenticatedRequest, res));

// GET /api/ml/listings/details/:itemId
router.get("/listings/details/:itemId", (req, res) => listingController.getItemDetails(req as AuthenticatedRequest, res));

// GET /api/ml/listings/performance/:itemId
router.get("/listings/performance/:itemId", (req, res) => listingController.getItemPerformance(req as AuthenticatedRequest, res));

// GET /api/ml/listings/experience/:itemId
router.get("/listings/experience/:itemId", (req, res) => listingController.getItemExperience(req as AuthenticatedRequest, res));

// PUT /api/ml/listings/:itemId - Editar anúncio
router.put("/listings/:itemId", (req, res) => listingController.editItem(req as AuthenticatedRequest, res));

// GET /api/ml/pricing
router.get("/pricing", (req, res) => listingController.getPricing(req as AuthenticatedRequest, res));

// POST /api/ml/pricing
router.post("/pricing", (req, res) => listingController.upsertPricing(req as AuthenticatedRequest, res));

// Rotas de SKU
// GET /api/ml/sku/search
router.get("/sku/search", (req, res) => skuController.searchBySku(req as AuthenticatedRequest, res));

// Rotas de Preços
// GET /api/ml/price/:itemId - Buscar preço de um item
router.get("/price/:itemId", (req, res) => priceController.getItemPrice(req as AuthenticatedRequest, res));

// POST /api/ml/prices/batch - Buscar preços de múltiplos itens (OTIMIZADO)
router.post("/prices/batch", (req, res) => priceController.getBatchPrices(req as AuthenticatedRequest, res));

// POST /api/ml/prices/bulk-process - Processar preificação em massa (Migrado da Edge Function)
router.post("/prices/bulk-process", (req, res) => priceController.processBulkPricing(req as AuthenticatedRequest, res));

// POST /api/ml/prices/calculate - Calcular precificação individual (Migrado da Edge Function)
router.post("/prices/calculate", (req, res) => priceController.calculatePricing(req as AuthenticatedRequest, res));

// Rotas de Contas
// GET /api/ml/accounts
router.get("/accounts", (req, res) => accountController.getAllAccounts(req as AuthenticatedRequest, res));

// Rotas do Robô (Página de Testes)
import { MLRobotController } from "../controllers/mlRobotController";
const robotController = new MLRobotController();

router.get("/robot/scan", (req, res) => robotController.scanAll(req, res));
router.get("/robot/scan/:ownerId", (req, res) => robotController.scanSingle(req, res));
router.get("/robot/alerts", (req, res) => robotController.getAlerts(req, res));

export default router;
