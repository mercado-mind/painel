import { Router } from "express";
import { AuthController } from "../controllers/authController";

const router = Router();
const authController = new AuthController();

router.get("/ml/init", authController.initMLAuth);
router.get("/ml/callback", authController.handleMLCallback);
router.post("/login", authController.login.bind(authController));
router.post("/forgot-password", authController.forgotPassword.bind(authController));
router.post("/reset-password", authController.resetPassword.bind(authController));

// Debug endpoint (apenas desenvolvimento)
router.post("/debug/generate-reset-link", authController.generateResetLink.bind(authController));

export default router;
