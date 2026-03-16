import { Router } from 'express';
import { LogsController } from '../controllers/logsController';
import { authenticateUser } from '../middlewares/authMiddleware';

const router = Router();
const logsController = new LogsController();

// All routes require authentication
// System logs
router.get("/", authenticateUser, logsController.getLogs.bind(logsController));
router.delete("/", authenticateUser, logsController.deleteAllLogs.bind(logsController));

// Action logs
router.get("/actions", authenticateUser, logsController.getActionLogs.bind(logsController));
router.post("/actions", authenticateUser, logsController.createLog.bind(logsController));
router.delete("/actions", authenticateUser, logsController.deleteActionLogs.bind(logsController));

export default router;
