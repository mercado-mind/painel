import { Router } from "express";
import { WhiteLabelTasksController } from "../controllers/whiteLabelTasksController";
import { authenticateUser, AuthenticatedRequest } from "../middlewares/authMiddleware";

const router = Router();
const controller = new WhiteLabelTasksController();

// Todas as rotas de tarefas internas requerem autenticação
router.use(authenticateUser);

/**
 * GET /api/white-label-tasks
 * Retorna lista de tarefas para o usuário (como cliente ou como aluno)
 */
router.get("/", (req, res) => controller.getTasks(req as AuthenticatedRequest, res));

/**
 * POST /api/white-label-tasks
 * Cria uma nova tarefa interna (chamado pelo cliente_white_label)
 */
router.post("/", (req, res) => controller.createTask(req as AuthenticatedRequest, res));

/**
 * PATCH /api/white-label-tasks/:id
 * Atualiza uma tarefa interna (status, campos, etc)
 */
router.patch("/:id", (req, res) => controller.updateTask(req as AuthenticatedRequest, res));

/**
 * DELETE /api/white-label-tasks/:id
 * Exclui uma tarefa interna
 */
router.delete("/:id", (req, res) => controller.deleteTask(req as AuthenticatedRequest, res));

export default router;
