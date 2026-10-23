import { Router } from "express";
import { ClickUpController } from "../controllers/clickupController";
import { authenticateUser, AuthenticatedRequest } from "../middlewares/authMiddleware";
import { upload, validateTaskUploadSize } from "../middlewares/uploadMiddleware";
import multer from "multer";

const router = Router();
const controller = new ClickUpController();

// Webhook rote is public (called by ClickUp)
router.post("/webhook", (req, res) => controller.handleWebhook(req, res));

// Middleware de autenticação para as demais rotas
router.use(authenticateUser);

// GET /api/clickup/folders
router.get("/folders", (req, res) => controller.getFolders(req as AuthenticatedRequest, res));

// POST /api/clickup/tasks (POST porque o payload de listIds pode ser grande)
router.post("/tasks", (req, res) => controller.getTasks(req as AuthenticatedRequest, res));
router.post("/task", (req, res) => controller.getTask(req as AuthenticatedRequest, res));
router.post("/tasks-summary", (req, res) => controller.getTasksSummary(req as AuthenticatedRequest, res));
router.post("/report-tasks", (req, res) => controller.getReportTasks(req as AuthenticatedRequest, res));
router.get("/operational-summary", (req, res) => controller.getOperationalSummary(req as AuthenticatedRequest, res));
router.get("/operational-routine", (req, res) => controller.getOperationalRoutine(req as AuthenticatedRequest, res));
router.get("/task-comments/:taskId", (req, res) => controller.getTaskComments(req as AuthenticatedRequest, res));
router.post("/task-comments/:taskId/refresh", (req, res) => controller.refreshTaskComments(req as AuthenticatedRequest, res));
router.get("/operational-client-analysis", (req, res) => controller.getOperationalClientAnalysis(req as AuthenticatedRequest, res));
router.get("/client-commerce-metrics", (req, res) => controller.getClientCommerceMetrics(req as AuthenticatedRequest, res));
router.get("/assignment-settings", (req, res) => controller.getAssignmentSettings(req as AuthenticatedRequest, res));
router.put("/assignment-settings", (req, res) => controller.updateAssignmentSettings(req as AuthenticatedRequest, res));

router.post("/create-task", upload.array("files"), validateTaskUploadSize, (req, res) => controller.createTask(req as AuthenticatedRequest, res), (err: unknown, _req, res, _next) => {
    if (err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE") {
        return res.status(413).json({ error: "Limite de imagem atingido. Adicione fotos com até 5 MB." });
    }
    return res.status(500).json({ error: "Não foi possível processar as imagens." });
});
router.post("/create-market-research", upload.array("files"), (req, res) => controller.createMarketResearchTask(req as AuthenticatedRequest, res));
router.post("/create-general-task", upload.array("files"), (req, res) => controller.createGeneralTask(req as AuthenticatedRequest, res));

export default router;
