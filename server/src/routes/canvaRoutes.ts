import { Router } from "express";
import { CanvaController } from "../controllers/canvaController";

const router = Router();
const canvaController = new CanvaController();

// GET /api/canva/auth/init - Inicia o fluxo de autorização GLOBAL
router.get("/auth/init", (req, res) => canvaController.initAuth(req, res));

// GET /api/canva/status - Verifica se a conta mestre está conectada
router.get("/status", (req, res) => canvaController.getStatus(req, res));

// POST /api/canva/export - Exporta imagem para o Canva Assets
router.post("/export", (req, res) => canvaController.exportToCanva(req, res));

// GET /api/canva/callback - Callback para o OAuth2 (Público, chamado pelo Canva)
router.get("/callback", (req, res) => canvaController.handleCallback(req, res));

export default router;
