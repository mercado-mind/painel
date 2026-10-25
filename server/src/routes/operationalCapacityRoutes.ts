import { Router } from "express";
import { authenticateUser, AuthenticatedRequest } from "../middlewares/authMiddleware";
import { OperationalCapacityController } from "../controllers/operationalCapacityController";
import { requireAdmin } from "../middlewares/requireAdmin";

const router = Router();
const controller = new OperationalCapacityController();

// Todos os endpoints: autenticado E role = admin (403 para os demais).
router.use(authenticateUser);
router.use((req, res, next) => requireAdmin(req as AuthenticatedRequest, res, next));

router.get("/dashboard", (req, res) => controller.dashboard(req as AuthenticatedRequest, res));
router.get("/settings", (req, res) => controller.settings(req as AuthenticatedRequest, res));
router.put("/settings", (req, res) => controller.saveSettings(req as AuthenticatedRequest, res));

export default router;
