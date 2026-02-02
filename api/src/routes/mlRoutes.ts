import { Router } from "express";
import { MLListingController } from "../controllers/mlListingController";
import { MLAccountController } from "../controllers/mlAccountController";
import { authenticateUser } from "../middlewares/authMiddleware";

const router = Router();
const listingController = new MLListingController();
const accountController = new MLAccountController();

// Todas as rotas abaixo requerem autenticação
router.use(authenticateUser);

// Rotas de Listings
// GET /api/ml/listings
router.get("/listings", (req, res) => listingController.getListings(req as any, res));

// Rotas de Contas
// GET /api/ml/accounts
router.get("/accounts", (req, res) => accountController.getAllAccounts(req as any, res));

export default router;
