import { Router } from "express";
import { AsaasController } from "../controllers/asaasController";
import { authenticateUser } from "../middlewares/authMiddleware";

const router = Router();
const controller = new AsaasController();

// Todas as rotas de asaas requerem autenticação (exceto webhook que é em outro arquivo)
router.use(authenticateUser);

router.get("/status", (req, res) => controller.getStatus(req, res));
router.post("/checkout", (req, res) => controller.createCheckout(req, res));
router.post("/checkout-recharge", (req, res) => controller.createRecharge(req, res));
router.get("/check-payment/:id", (req, res) => controller.checkPaymentStatus(req, res));
router.get("/billing", (req, res) => controller.getBilling(req, res));
router.post("/update-card", (req, res) => controller.updateCard(req, res));
router.post("/cancel-subscription", (req, res) => controller.cancelSubscription(req, res));

export default router;
