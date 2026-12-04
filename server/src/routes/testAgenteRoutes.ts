/**
 * [TESTE] Rotas da página de homologação "Testando Agente".
 * Montado em /api/test-agente. Isolado — pode apagar este arquivo + a linha no index.ts depois.
 */
import express from "express";
import { authenticateUser, AuthenticatedRequest } from "../middlewares/authMiddleware";
import { gerarCopy, hasApiKey } from "../services/adCopyAgent";
import { supabase } from "../config/supabase";
import { randomUUID } from "crypto";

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

/**
 * Grava a execução no padrão do ecossistema: tabela agent_runs (telemetria = span).
 * trace_id agrupa o fluxo; agent_slug liga ao registro em `agents`. Fire-and-forget.
 */
async function registrarRun(
  req: AuthenticatedRequest,
  input: { titulo?: string; ficha?: string; descricao?: string },
  r: Awaited<ReturnType<typeof gerarCopy>>,
) {
  try {
    const failures = (r.validacao?.itens || []).filter((i) => !i.ok).map((i) => i.campo);
    const { error } = await supabase.from("agent_runs").insert({
      trace_id: randomUUID(),
      agent_slug: "anuncio-copy",
      operacao: "invoke",
      status: r.error ? "erro" : "ok",
      entrada: input,
      saida: r.copy,
      validacao: r.validacao,
      passou: r.validacao?.ok ?? false,
      erros: failures,
      usage: r.usage,
      modelo: r.model,
      user_id: req.user?.id ?? null,
      terminado_em: new Date().toISOString(),
    });
    if (error) console.error("[test-agente] registrarRun:", error.message);
  } catch (e: any) {
    console.error("[test-agente] registrarRun (exceção):", e?.message);
  }
}

export default router;
