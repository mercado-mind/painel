import { Router } from "express";
import { MarketResearchController } from "../controllers/marketResearchController";

const router = Router();
const controller = new MarketResearchController();

// Middleware para configurar CORS específico para os webhooks
router.use((req, res, next) => {
    res.header('Access-Control-Allow-Origin', '*');
    res.header('Access-Control-Allow-Methods', 'GET, POST');
    res.header('Access-Control-Allow-Headers', 'DNT,User-Agent,X-Requested-With,If-Modified-Since,Cache-Control,Content-Type,Range');

    // Tratar requisições OPTIONS (Preflight)
    if (req.method === 'OPTIONS') {
        return res.sendStatus(200);
    }
    next();
});

// Rotas de Callback Públicas (Sem autenticação - Uso Interno)
router.post("/callback", (req, res) => controller.receiveMarketResearch(req, res));
router.post("/pricing-callback", (req, res) => controller.receivePricing(req, res));

export default router;
