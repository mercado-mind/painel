import { Router } from "express";
import multer from "multer";
import { authenticateUser, AuthenticatedRequest } from "../middlewares/authMiddleware";
import { canEditKb, canReadKb, kbViewerKind } from "../middlewares/requireAdmin";
import { KbService, KbTablesMissingError } from "../services/kbService";

/**
 * Base de Conhecimento (/base-de-conhecimento). Leitura: time interno e clientes ativos (cliente só vê o que é para clientes).
 * /manage/*: cadastro e publicação, só admin ou quem tem o acesso extra "processos".
 */
const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024, files: 1 } });

router.use(authenticateUser);
router.use((req, res, next) => (canReadKb((req as AuthenticatedRequest).user) ? next() : res.status(403).json({ error: "Seu acesso à Base de Conhecimento não está liberado." })));
router.use((_req, res, next) => { res.setHeader("Cache-Control", "private, no-store"); next(); });
const editorOnly = (req: any, res: any, next: any) => (canEditKb((req as AuthenticatedRequest).user) ? next() : res.status(403).json({ error: "Só quem tem a função Processos pode cadastrar." }));
const viewer = (req: any) => ({ id: String(req.user.id), canEdit: canEditKb(req.user), kind: kbViewerKind(req.user)! });

const wrap = (label: string, fn: (req: any) => Promise<any> | any) => async (req: any, res: any) => {
    try {
        const result = await fn(req);
        if (result === null) return res.status(404).json({ error: "Não encontrado" });
        return result?.errors ? res.status(400).json({ error: result.errors.join(" ") }) : res.json(result);
    } catch (error: any) {
        if (error instanceof KbTablesMissingError) return res.status(409).json({ error: error.message, needsMigration: true });
        console.error(`[Base de Conhecimento] ${label}:`, error?.message || error);
        return res.status(500).json({ error: `Erro ao ${label}` });
    }
};

router.get("/home", wrap("carregar a base", (req) => KbService.home(viewer(req))));
router.get("/processes/:slug", wrap("carregar o processo", (req) => KbService.process(String(req.params.slug), viewer(req), req.query.preview === "1")));
router.post("/questions", wrap("enviar a dúvida", (req) => KbService.ask(viewer(req), req.body)));

router.get("/manage", editorOnly, wrap("carregar os processos", () => KbService.manage()));
router.post("/manage/processes", editorOnly, wrap("criar o processo", (req) => KbService.create(viewer(req), req.body)));
router.get("/manage/processes/:id", editorOnly, wrap("abrir o processo", (req) => KbService.forEdit(String(req.params.id))));
router.put("/manage/processes/:id", editorOnly, wrap("salvar o rascunho", (req) => KbService.saveDraft(viewer(req), String(req.params.id), req.body)));
router.post("/manage/processes/:id/publish", editorOnly, wrap("publicar", (req) => KbService.publish(viewer(req), String(req.params.id), req.body?.note)));
router.post("/manage/processes/:id/archive", editorOnly, wrap("arquivar", (req) => KbService.setArchived(String(req.params.id), req.body?.archived !== false)));
router.post("/manage/processes/:id/restore", editorOnly, wrap("restaurar a versão", (req) => KbService.restore(viewer(req), String(req.params.id), Number(req.body?.version))));
router.post("/manage/questions/:id/answer", editorOnly, wrap("responder", (req) => KbService.answer(viewer(req), String(req.params.id), req.body?.answer)));
router.post("/manage/categories", editorOnly, wrap("salvar a categoria", (req) => KbService.saveCategory(req.body)));
router.put("/manage/categories/:id", editorOnly, wrap("salvar a categoria", (req) => KbService.saveCategory(req.body, String(req.params.id))));
router.delete("/manage/categories/:id", editorOnly, wrap("excluir a categoria", (req) => KbService.deleteCategory(String(req.params.id))));
const stepFile = (req: any, res: any, next: any) => multer({ storage: multer.memoryStorage(), limits: { fileSize: 4 * 1024 * 1024, files: 1 } }).single("file")(req, res, (error: any) =>
    error ? res.status(400).json({ error: error?.code === "LIMIT_FILE_SIZE" ? "O arquivo pode ter no máximo 4 MB." : "Não foi possível ler o arquivo." }) : next());
router.post("/manage/etapas/arquivo", editorOnly, stepFile, wrap("enviar o arquivo", (req) => (req.file ? KbService.uploadStepFile(req.file) : { errors: ["Escolha um arquivo."] })));
router.get("/manage/etapas", editorOnly, wrap("carregar as etapas", () => KbService.onboardingFlow()));
router.post("/manage/etapas", editorOnly, wrap("criar a etapa", (req) => KbService.saveOnboardingStep(viewer(req), req.body)));
router.put("/manage/etapas/ordem", editorOnly, wrap("salvar a ordem", (req) => KbService.reorderOnboardingSteps(req.body?.ids)));
router.put("/manage/etapas/:id", editorOnly, wrap("salvar a etapa", (req) => KbService.saveOnboardingStep(viewer(req), req.body, String(req.params.id))));
router.put("/manage/etapas/:id/ativa", editorOnly, wrap("ativar/inativar a etapa", (req) => KbService.setOnboardingStepActive(viewer(req), String(req.params.id), req.body?.active)));
router.delete("/manage/etapas/:id", editorOnly, wrap("excluir a etapa", (req) => KbService.deleteOnboardingStep(String(req.params.id))));
router.post("/manage/import", editorOnly, wrap("importar o texto", (req) => KbService.importMarkdown(String(req.body?.markdown || ""))));
router.post("/manage/images", editorOnly, upload.single("file"), wrap("enviar a imagem", (req) => (req.file ? KbService.uploadImage(req.file) : { errors: ["Escolha uma imagem."] })));

export default router;
