import { Router } from "express";
import { SupportController } from "../controllers/supportController";
import { authenticateUser } from "../middlewares/authMiddleware";
import multer from "multer";

const router = Router();
const supportController = new SupportController();
const upload = multer();

// Todas as rotas de suporte exigem autenticação
router.use(authenticateUser);

router.post("/tickets", upload.array("files"), supportController.createTicket);
router.get("/tickets", supportController.getTickets);

export default router;
