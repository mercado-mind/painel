import { Router } from "express";
import { SupportController } from "../controllers/supportController";
import { authenticateUser } from "../middlewares/authMiddleware";
import multer from "multer";

const router = Router();
const supportController = new SupportController();

// Configuração de upload com limite de 4.5MB (Limite da Vercel)
const upload = multer({
  limits: { fileSize: 4.5 * 1024 * 1024 }
});

// Todas as rotas de suporte exigem autenticação
router.use(authenticateUser);

/**
 * POST /api/support/tickets
 * Tratamento de upload com retorno de erro amigável para limite de tamanho
 */
router.post("/tickets", (req, res, next) => {
  upload.array("files")(req, res, (err) => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({ error: "Um ou mais arquivos são muito grandes. O limite máximo permitido é de 4.5MB por arquivo." });
      }
      return res.status(400).json({ error: `Erro no upload: ${err.message}` });
    } else if (err) {
      return res.status(500).json({ error: "Ocorreu um erro interno ao processar os arquivos do ticket." });
    }
    next();
  });
}, supportController.createTicket);
router.get("/tickets", supportController.getTickets);

export default router;
