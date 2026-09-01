import { Router } from 'express';
import { LogsController } from '../controllers/logsController';
import { SupabaseHealthController } from '../controllers/supabaseHealthController';
import { authenticateUser } from '../middlewares/authMiddleware';

const router = Router();
const logsController = new LogsController();
const supabaseHealthController = new SupabaseHealthController();

// All routes require authentication
// Infrastructure health
router.get("/infrastructure/supabase", authenticateUser, supabaseHealthController.getHealth.bind(supabaseHealthController));

// System logs
router.get("/operations", authenticateUser, logsController.getOperationReport.bind(logsController));
router.get("/", authenticateUser, logsController.getLogs.bind(logsController));
router.delete("/", authenticateUser, logsController.deleteAllLogs.bind(logsController));

// Action logs
router.get("/actions", authenticateUser, logsController.getActionLogs.bind(logsController));
router.post("/actions", authenticateUser, logsController.createLog.bind(logsController));
router.delete("/actions", authenticateUser, logsController.deleteActionLogs.bind(logsController));

export default router;
