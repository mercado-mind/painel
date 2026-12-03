import { Router } from "express";
import { authenticateUser, AuthenticatedRequest } from "../middlewares/authMiddleware";
import { referenceLookup, saveDraft } from "../services/adDraftService";

/**
 * Criação automática de anúncio — fatia 1 (homologação).
 * POST /api/ad-draft/reference  -> puxa o anúncio de referência (Scavio) + campos obrigatórios da categoria.
 * POST /api/ad-draft            -> grava o rascunho confirmado pelo cliente.
 */
const router = Router();
router.use(authenticateUser);

router.post("/reference", async (req, res) => {
    const userId = (req as AuthenticatedRequest).user!.id;
    const { link, owner_id } = req.body || {};
    try {
        return res.json(await referenceLookup(userId, owner_id, String(link || "")));
    } catch (error: any) {
        const status = Number(error?.status) || 500;
        return res.status(status).json({ error: error?.message || "Não foi possível consultar o link de referência." });
    }
});

router.post("/", async (req, res) => {
    const userId = (req as AuthenticatedRequest).user!.id;
    const b = req.body || {};
    try {
        const result = await saveDraft(userId, {
            ownerId: b.owner_id,
            listId: b.list_id,
            productName: b.product_name,
            referenceLink: b.reference_link,
            categoryId: b.category_id,
            categoryPath: b.category_path,
            reference: b.reference,
            scavioRaw: b.scavio_raw,
            confirmedSpecs: b.confirmed_specs,
            dimensions: b.dimensions,
            cost: b.cost != null ? Number(b.cost) : null,
            stock: b.stock != null ? Number(b.stock) : null,
            warrantyDays: b.warranty_days != null ? Number(b.warranty_days) : null,
            flex: b.flex,
            description: b.description,
            clickupTaskId: b.clickup_task_id,
        });
        return res.json(result);
    } catch (error: any) {
        const status = Number(error?.status) || 500;
        return res.status(status).json({ error: error?.message || "Não foi possível salvar o rascunho." });
    }
});

export default router;
