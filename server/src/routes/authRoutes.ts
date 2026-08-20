import { Router } from "express";
import { AuthController } from "../controllers/authController";
import { authenticateUser } from "../middlewares/authMiddleware";
import { authLimiter, refreshLimiter } from "../middlewares/rateLimiter";

const router = Router();
const authController = new AuthController();

router.get("/ml/init", authLimiter, authController.initMLAuth); // Conectar ML considero Auth/Sensitive
router.get("/ml/callback", authController.handleMLCallback);
router.post("/login", authLimiter, authController.login.bind(authController));
router.post("/register", authLimiter, authController.register.bind(authController));
router.get("/public-stats", authController.getPublicStats.bind(authController));
router.post("/refresh", refreshLimiter, authController.refreshSession.bind(authController));
router.post("/forgot-password", authLimiter, authController.forgotPassword.bind(authController));
router.post("/reset-password", authLimiter, authController.resetPassword.bind(authController));
router.get("/me", refreshLimiter, authenticateUser, authController.getMe.bind(authController));
router.put("/onboarding", authenticateUser, authController.saveOnboarding.bind(authController));
router.post("/create-employee", authenticateUser, authController.createEmployee.bind(authController));
router.put("/update-client", authenticateUser, authController.updateClient.bind(authController));
router.put("/update-user", authenticateUser, authController.updateUser.bind(authController));
router.get("/users", authenticateUser, authController.listUsers.bind(authController));
router.get("/my-clients", authenticateUser, authController.listMyClients.bind(authController));
router.delete("/delete-client", authenticateUser, authController.deleteClient.bind(authController));

// Debug endpoint (apenas desenvolvimento)
router.post("/debug/generate-reset-link", authController.generateResetLink.bind(authController));

export default router;
