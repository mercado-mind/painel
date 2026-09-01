import { Router } from "express";
import { WhiteLabelTasksController } from "../controllers/whiteLabelTasksController";
import { authenticateUser, AuthenticatedRequest } from "../middlewares/authMiddleware";
import { supabase } from "../config/supabase";
import axios from "axios";
import multer from "multer";

const router = Router();
const controller = new WhiteLabelTasksController();

// Configuração de upload local com limite de 4.5MB (Limite da Vercel)
const upload = multer({
  limits: { fileSize: 4.5 * 1024 * 1024 }
});

/**
 * GET /api/white-label-tasks/assets/*
 * Proxy de assets para o bucket white-label-tasks (Público para tags <img>)
 */
router.get("/assets/*", async (req: any, res) => {
  try {
    const filePath = req.params[0]; // Captura tudo após /assets/
    if (!filePath) return res.status(400).send("Caminho do arquivo ausente");

    const { data: { publicUrl } } = supabase.storage.from('white-label-tasks').getPublicUrl(filePath);

    const response = await axios({
      url: publicUrl,
      method: 'GET',
      responseType: 'stream'
    });

    const contentType = response.headers['content-type'];
    res.setHeader('Content-Type', typeof contentType === 'string' ? contentType : 'image/png');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    response.data.pipe(res);
  } catch (err: any) {
    console.error("[TasksProxy] Erro ao buscar asset:", err.message);
    res.status(404).send("Arquivo não encontrado");
  }
});

// Todas as rotas de tarefas operacionais requerem autenticação
router.use(authenticateUser);

/**
 * POST /api/white-label-tasks/upload
 * Endpoint para upload de arquivos via backend (evita RLS do Supabase e limita tamanho)
 */
router.post("/upload", (req, res, next) => {
  upload.single("file")(req, res, (err) => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({ error: "O arquivo é muito grande. O limite máximo permitido é de 4.5MB." });
      }
      return res.status(400).json({ error: `Erro no upload: ${err.message}` });
    } else if (err) {
      return res.status(500).json({ error: "Ocorreu um erro interno ao processar o arquivo." });
    }
    next();
  });
}, (req, res) => controller.uploadFile(req as AuthenticatedRequest, res));

/**
 * GET /api/white-label-tasks
 * Retorna lista de tarefas
 */
router.get("/", (req, res) => controller.getTasks(req as AuthenticatedRequest, res));

/**
 * POST /api/white-label-tasks
 * Cria uma nova tarefa
 */
router.post("/", (req, res) => controller.createTask(req as AuthenticatedRequest, res));

/**
 * PATCH /api/white-label-tasks/:id
 */
router.patch("/:id", (req, res) => controller.updateTask(req as AuthenticatedRequest, res));

/**
 * DELETE /api/white-label-tasks/:id
 */
router.delete("/:id", (req, res) => controller.deleteTask(req as AuthenticatedRequest, res));

export default router;
