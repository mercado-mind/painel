import { Router } from "express";
import { WhiteLabelFormsController } from "../controllers/whiteLabelFormsController";
import { authenticateUser, AuthenticatedRequest } from "../middlewares/authMiddleware";

const router = Router();
const controller = new WhiteLabelFormsController();

router.use(authenticateUser);

/**
 * GET /api/white-label-forms
 * Retorna lista de formulários dinâmicos
 */
router.get("/", (req, res) => controller.getForms(req as AuthenticatedRequest, res));

/**
 * POST /api/white-label-forms
 * Cria um novo formulário (apenas para alunos)
 */
router.post("/", (req, res) => controller.createForm(req as AuthenticatedRequest, res));

router.patch("/:id", (req, res) => controller.updateForm(req as AuthenticatedRequest, res));

/**
 * DELETE /api/white-label-forms/:id
 * Remove um formulário
 */
router.delete("/:id", (req, res) => controller.deleteForm(req as AuthenticatedRequest, res));

export default router;
