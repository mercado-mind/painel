import { Router } from 'express';
import { LogsController } from '../controllers/logsController';
import { authenticateUser } from '../middlewares/authMiddleware';

const router = Router();
const logsController = new LogsController();

// All routes require authentication
router.get("/", authenticateUser, logsController.getLogs.bind(logsController));
router.post("/", authenticateUser, logsController.createLog.bind(logsController));
router.delete("/", authenticateUser, logsController.deleteAllLogs.bind(logsController));

export default router;
