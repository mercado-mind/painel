import { Router } from "express";
import { authenticateUser } from "../middlewares/authMiddleware";
import { LicenseController } from "../controllers/licenseController";

const router = Router();
const controller = new LicenseController();

// Todas as rotas de checkout de licença precisam de autenticação
router.use(authenticateUser);

router.get("/status", (req, res) => controller.getStatus(req, res));
router.post("/checkout", (req, res) => controller.createCheckout(req, res));

export default router;
