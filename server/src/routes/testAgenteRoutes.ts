/**
 * [TESTE] Rotas da página de homologação "Testando Agente".
 * Montado em /api/test-agente. Isolado — pode apagar este arquivo + a linha no index.ts depois.
 */
import express from "express";
import { authenticateUser, AuthenticatedRequest } from "../middlewares/authMiddleware";
import { gerarCopy, hasApiKey } from "../services/adCopyAgent";

const router = express.Router();
router.use(authenticateUser);

router.get("/status", (_req, res) => res.json({ ok: true, hasApiKey: hasApiKey() }));

router.post("/gerar", async (req: AuthenticatedRequest, res) => {
  try {
    const { titulo, ficha, descricao } = (req.body || {}) as { titulo?: string; ficha?: string; descricao?: string };
    const r = await gerarCopy({ titulo, ficha, descricao });
    if (r.error) return res.status(r.error.includes("ANTHROPIC") ? 503 : 400).json(r);
    return res.json(r);
  } catch (e: any) {
    return res.status(500).json({ error: e?.message || "Erro inesperado" });
  }
});

export default router;
