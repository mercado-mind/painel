import { Router } from "express";
import { authenticateUser, AuthenticatedRequest } from "../middlewares/authMiddleware";
import { requireAdmin } from "../middlewares/requireAdmin";
import { lookupCatalog, ReferenceItemError } from "../services/referenceItemService";

/** Consulta de catálogo do Mercado Livre por link, nome ou EAN: só admin. GET /api/reference-item?link=… */
const router = Router();
router.use(authenticateUser);
router.use((req, res, next) => requireAdmin(req as AuthenticatedRequest, res, next));

router.get("/", async (req, res) => {
    const link = String(req.query.link || "");
    try {
        const product = String(req.query.product || "").trim().toUpperCase();
        return res.json(await lookupCatalog((req as AuthenticatedRequest).user!.id, link, /^MLB\d{6,13}$/.test(product) ? product : undefined));
    } catch (error: any) {
        if (error instanceof ReferenceItemError) return res.status(error.status).json({ error: error.message });
        console.error("[ReferenceItem]", error?.message || error);
        return res.status(500).json({ error: "Não foi possível consultar o catálogo." });
    }
});

export default router;
