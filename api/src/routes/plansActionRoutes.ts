import { Router } from "express";
import { PlansActionController } from "../controllers/plansActionController";
import { authenticateUser, AuthenticatedRequest } from "../middlewares/authMiddleware";

const router = Router();
const controller = new PlansActionController();

router.use(authenticateUser);

// Rotas específicas devem vir ANTES das rotas com parâmetros dinâmicos
router.get("/kpis", (req, res) => controller.getKpis(req as AuthenticatedRequest, res));
router.get("/", (req, res) => controller.getAll(req as AuthenticatedRequest, res));
router.get("/structure", (req, res) => controller.getStructure(req as AuthenticatedRequest, res));
router.post("/", (req, res) => controller.create(req as AuthenticatedRequest, res));
router.post("/seed", (req, res) => controller.seedStructure(req as AuthenticatedRequest, res));

// Rotas de Templates (específicas)
router.get("/templates", (req, res) => controller.getTemplates(req as AuthenticatedRequest, res));
router.post("/templates", (req, res) => controller.saveTemplate(req as AuthenticatedRequest, res));
router.put("/templates/:id", (req, res) => controller.saveTemplate(req as AuthenticatedRequest, res));
router.delete("/templates/:id", (req, res) => controller.deleteTemplate(req as AuthenticatedRequest, res));

// Rotas de Gerenciamento da Estrutura (específicas)
router.post("/sections", (req, res) => controller.saveSection(req as AuthenticatedRequest, res));
router.delete("/sections/:id", (req, res) => controller.deleteSection(req as AuthenticatedRequest, res));
router.post("/fields", (req, res) => controller.saveField(req as AuthenticatedRequest, res));
router.delete("/fields/:id", (req, res) => controller.deleteField(req as AuthenticatedRequest, res));

// Rotas com parâmetros dinâmicos (devem vir por último)
// Adicionada regex para garantir que :id seja um UUID e não confunda com outras rotas
router.get("/:id([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})", (req, res) => controller.getById(req as AuthenticatedRequest, res));
router.put("/:id", (req, res) => controller.update(req as AuthenticatedRequest, res));
router.delete("/:id", (req, res) => controller.delete(req as AuthenticatedRequest, res));

export default router;
