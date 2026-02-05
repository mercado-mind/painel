import { Router } from "express";
import { MarketResearchController } from "../controllers/marketResearchController";

const router = Router();
const controller = new MarketResearchController();

// Rotas de Callback Públicas (Sem autenticação - Uso Interno)
router.post("/callback", (req, res) => controller.receiveMarketResearch(req, res));
router.post("/pricing-callback", (req, res) => controller.receivePricing(req, res));

export default router;
