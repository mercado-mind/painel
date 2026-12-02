import { Router } from "express";
import { authenticateUser, AuthenticatedRequest } from "../middlewares/authMiddleware";
import { requireAdmin } from "../middlewares/requireAdmin";
import { lookupReferenceItem, ReferenceItemError } from "../services/referenceItemService";

/** Consulta de anúncio por link (concorrente ou referência): só admin. GET /api/reference-item?link=… */
const router = Router();
router.use(authenticateUser);
router.use((req, res, next) => requireAdmin(req as AuthenticatedRequest, res, next));

router.get("/", async (req, res) => {
    const link = String(req.query.link || "");
    try {
        return res.json(await lookupReferenceItem((req as AuthenticatedRequest).user!.id, link));
    } catch (error: any) {
        if (error instanceof ReferenceItemError) return res.status(error.status).json({ error: error.message });
        console.error("[ReferenceItem]", error?.message || error);
        return res.status(500).json({ error: "Não foi possível consultar o anúncio." });
    }
});

export default router;
