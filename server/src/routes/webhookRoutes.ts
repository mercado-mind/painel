import { Router } from "express";
import { MarketResearchController } from "../controllers/marketResearchController";
import { AsaasController } from "../controllers/asaasController";

import { HotmartWebhookController } from "../controllers/hotmartWebhookController";

const router = Router();
const marketController = new MarketResearchController();
const asaasController = new AsaasController();
const hotmartWebhookController = new HotmartWebhookController();

// Rotas de Callback Públicas (Sem autenticação - Uso Interno)
router.post("/callback", (req, res) => marketController.receiveMarketResearch(req, res));
router.post("/pricing-callback", (req, res) => marketController.receivePricing(req, res));
router.post("/asaas-checkout", (req, res) => asaasController.handleWebhook(req, res));
router.post("/hotmart-callback", (req, res) => hotmartWebhookController.handleWebhook(req, res));

export default router;
