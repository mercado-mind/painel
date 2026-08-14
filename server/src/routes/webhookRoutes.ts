import { Router } from "express";
import { MarketResearchController } from "../controllers/marketResearchController";
import { AsaasController } from "../controllers/asaasController";

import { HotmartWebhookController } from "../controllers/hotmartWebhookController";
import { ClickUpWebhookController } from "../controllers/clickupWebhookController";

const router = Router();
const marketController = new MarketResearchController();
const asaasController = new AsaasController();
const hotmartWebhookController = new HotmartWebhookController();
const clickupWebhookController = new ClickUpWebhookController();

// Rotas de Callback Públicas (Sem autenticação - Uso Interno)
router.post("/callback", (req, res) => marketController.receiveMarketResearch(req, res));
router.post("/pricing-callback", (req, res) => marketController.receivePricing(req, res));
router.post("/asaas-checkout", (req, res) => asaasController.handleWebhook(req, res));
router.post("/hotmart-callback", (req, res) => hotmartWebhookController.handleWebhook(req, res));
router.post("/clickup-callback", (req, res) => clickupWebhookController.handleWebhook(req, res));

export default router;
