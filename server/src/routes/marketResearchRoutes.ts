import { Router } from "express";
import { MarketResearchController } from "../controllers/marketResearchController";
import { authenticateUser, AuthenticatedRequest } from "../middlewares/authMiddleware";

const router = Router();
const controller = new MarketResearchController();

router.use(authenticateUser);

router.post("/lookup", (req, res) => controller.lookup(req as AuthenticatedRequest, res));
router.get("/", (req, res) => controller.getAll(req as AuthenticatedRequest, res));
router.get("/pricing", (req, res) => controller.getPricing(req as AuthenticatedRequest, res));
router.get("/:id", (req, res) => controller.getById(req as AuthenticatedRequest, res));

export default router;
