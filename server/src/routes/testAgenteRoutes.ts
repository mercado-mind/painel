/**
 * [TESTE] Rotas da página de homologação "Testando Agente".
 * Montado em /api/test-agente. Isolado — pode apagar este arquivo + a linha no index.ts depois.
 */
import express from "express";
import { authenticateUser, AuthenticatedRequest } from "../middlewares/authMiddleware";
import { gerarCopy, hasApiKey } from "../services/adCopyAgent";
import { supabase } from "../config/supabase";

const router = express.Router();
router.use(authenticateUser);

router.get("/status", (_req, res) => res.json({ ok: true, hasApiKey: hasApiKey() }));

router.post("/gerar", async (req: AuthenticatedRequest, res) => {
  const input = (req.body || {}) as { titulo?: string; ficha?: string; descricao?: string };
  try {
    const r = await gerarCopy({ titulo: input.titulo, ficha: input.ficha, descricao: input.descricao });
    // Registra a geração (coleta p/ análise de erros e futuro autotreino). Fire-and-forget: nunca quebra a resposta.
    void registrarRun(req, input, r);
    if (r.error) return res.status(r.error.includes("ANTHROPIC") ? 503 : 400).json(r);
    return res.json(r);
  } catch (e: any) {
    return res.status(500).json({ error: e?.message || "Erro inesperado" });
  }
});

/** Grava uma linha em ad_copy_runs (DEV). Erros de log são engolidos de propósito. */
async function registrarRun(
  req: AuthenticatedRequest,
  input: { titulo?: string; ficha?: string; descricao?: string },
  r: Awaited<ReturnType<typeof gerarCopy>>,
) {
  try {
    const failures = (r.validacao?.itens || []).filter((i) => !i.ok).map((i) => i.campo);
    const { error } = await supabase.from("ad_copy_runs").insert({
      user_id: req.user?.id ?? null,
      model: r.model,
      input,
      output: r.copy,
      validation: r.validacao,
      passed: r.validacao?.ok ?? false,
      failures,
      usage: r.usage,
      error: r.error ?? null,
    });
    if (error) console.error("[test-agente] registrarRun:", error.message);
  } catch (e: any) {
    console.error("[test-agente] registrarRun (exceção):", e?.message);
  }
}

export default router;
