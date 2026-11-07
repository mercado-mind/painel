import { Router } from "express";
import multer from "multer";
import { ClientOnboardingController } from "../controllers/clientOnboardingController";
import { authenticateUser, AuthenticatedRequest } from "../middlewares/authMiddleware";
import { OnboardingStepsError, OnboardingStepsService } from "../services/onboardingStepsService";
import { COST_MAX_BYTES } from "../services/onboardingStepsRules";

const router = Router();
const controller = new ClientOnboardingController();
const logoUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024, files: 1 },
});

router.post("/forms", authenticateUser, controller.createForm.bind(controller));
router.get("/forms", authenticateUser, controller.listForms.bind(controller));
router.delete("/forms/:id", authenticateUser, controller.deleteForm.bind(controller));
router.get("/forms/:token", controller.getForm.bind(controller));
router.post("/forms/:token/submit", logoUpload.single("logo"), controller.submitForm.bind(controller));

// Etapas depois do formulário (mesmo link, sem login): Mercado Livre, colaborador e planilha de custo.
const costUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: COST_MAX_BYTES, files: 1 } });
const run = (label: string, fn: (req: any) => Promise<any>) => async (req: any, res: any) => {
    try {
        res.setHeader("Cache-Control", "no-store");
        return res.json(await fn(req));
    } catch (error: any) {
        if (error instanceof OnboardingStepsError) return res.status(error.status).json({ error: error.message });
        console.error(`[Onboarding etapas] ${label}:`, error?.message || error);
        return res.status(500).json({ error: `Não foi possível ${label}. Tente de novo.` });
    }
};
router.get("/forms/:token/etapas", run("carregar as etapas", (req) => OnboardingStepsService.status(String(req.params.token))));
router.post("/forms/:token/etapas/mercado-livre", run("abrir o Mercado Livre", (req) => OnboardingStepsService.mlConnectUrl(String(req.params.token))));
router.post("/forms/:token/etapas/sincronizar", run("iniciar a sincronização", (req) => OnboardingStepsService.startSync(String(req.params.token))));
router.post("/forms/:token/etapas/extra/:processId", run("salvar", (req) => OnboardingStepsService.extraDone(String(req.params.token), String(req.params.processId))));
router.post("/forms/:token/etapas/colaborador", run("salvar", (req) => OnboardingStepsService.collaboratorInvited(String(req.params.token))));
// Erro do multer (arquivo grande) vira JSON legível, em vez da página de erro do Express.
const costFile = (req: any, res: any, next: any) => costUpload.single("file")(req, res, (error: any) => {
    if (!error) return next();
    return res.status(400).json({ error: error?.code === "LIMIT_FILE_SIZE" ? "O arquivo pode ter no máximo 4 MB." : "Não foi possível ler o arquivo. Tente de novo." });
});
router.post("/forms/:token/etapas/custo", costFile, run("enviar a planilha", (req) =>
    OnboardingStepsService.costSheet(String(req.params.token), { file: req.file, url: req.body?.url, later: req.body?.later === "true" || req.body?.later === true })));

// Time (aba Clientes): confirmar o acesso de colaborador e abrir a planilha de custo.
const staffOnly = (req: any, res: any, next: any) => {
    const user = (req as AuthenticatedRequest).user;
    return user && user.isActive && (user.role === "admin" || user.role === "funcionario") ? next() : res.status(403).json({ error: "Acesso não autorizado" });
};
router.post("/forms/:id/colaborador-confirmado", authenticateUser, staffOnly, run("confirmar o acesso", (req) =>
    OnboardingStepsService.confirmCollaborator(String(req.params.id), String(req.user?.email || req.user?.id || ""), req.body?.confirmed !== false)));
router.get("/forms/:id/planilha-custo", authenticateUser, staffOnly, run("abrir a planilha", (req) => OnboardingStepsService.costSheetLink(String(req.params.id))));

export default router;
