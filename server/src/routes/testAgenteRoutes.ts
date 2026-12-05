/**
 * [TESTE] Rotas da página de homologação "Testando Agente".
 * Montado em /api/test-agente. Isolado — pode apagar este arquivo + a linha no index.ts depois.
 */
import express from "express";
import { authenticateUser, AuthenticatedRequest } from "../middlewares/authMiddleware";
import { gerarCopy, hasApiKey } from "../services/adCopyAgent";
import { gerarPrompts, gerarImagem, imagemConfig, TipoPeca } from "../services/adImageAgent";
import { supabase } from "../config/supabase";
import { randomUUID } from "crypto";

const router = express.Router();
router.use(authenticateUser);

router.get("/status", (_req, res) => res.json({ ok: true, hasApiKey: hasApiKey() }));

/* ================= IMAGEM (Estrutura de Fotos) ================= */

const BUCKET_IMAGENS = "test-agente-imagens";

// Status da parte de imagem: diz se a chave OpenAI está no ambiente e qual config vale.
router.get("/imagens/status", (_req, res) => res.json(imagemConfig()));

// Etapa 1: gera os 6 prompts a partir da foto de capa + ficha/título/descrição.
router.post("/imagens/prompts", async (req: AuthenticatedRequest, res) => {
  const b = (req.body || {}) as { titulo?: string; ficha?: string; descricao?: string; imagemBase64?: string };
  if (!b.imagemBase64) return res.status(400).json({ error: "Envie a foto de capa (imagemBase64)." });
  try {
    const r = await gerarPrompts({
      titulo: b.titulo,
      ficha: b.ficha,
      descricao: b.descricao,
      imagemBase64: b.imagemBase64,
    });
    if (r.error && !r.prompts.length) {
      return res.status(r.error.includes("OPENAI") ? 503 : 400).json(r);
    }
    return res.json(r);
  } catch (e: any) {
    return res.status(500).json({ error: e?.message || "Erro inesperado ao gerar prompts." });
  }
});

// Etapa 2: gera UMA imagem a partir de um prompt + a foto de capa (referência),
// sobe para o Storage da DEV e devolve a URL pública. O front chama 6x.
router.post("/imagens/gerar", async (req: AuthenticatedRequest, res) => {
  const b = (req.body || {}) as { tipo?: TipoPeca; prompt?: string; imagemBase64?: string; traceId?: string };
  if (!b.prompt) return res.status(400).json({ error: "Prompt é obrigatório." });
  if (!b.imagemBase64) return res.status(400).json({ error: "Foto de capa (referência) é obrigatória." });

  const traceId = b.traceId || randomUUID();
  const tipo = b.tipo || "peca";
  const inicio = Date.now();

  try {
    const r = await gerarImagem({ prompt: b.prompt, imagemBase64: b.imagemBase64 });
    if (r.error || !r.b64) {
      void registrarImagemRun(req, { traceId, tipo, promptLen: b.prompt.length }, null, r.error, r.model, inicio);
      return res.status(r.error?.includes("OPENAI") ? 503 : 400).json({ error: r.error || "Falha ao gerar imagem.", model: r.model });
    }

    // Sobe no Storage (service-role ignora RLS) e devolve URL pública.
    const buffer = Buffer.from(r.b64, "base64");
    const userId = req.user?.id || "anon";
    const filePath = `${userId}/${traceId}/${tipo}.png`;
    const { error: upErr } = await supabase.storage
      .from(BUCKET_IMAGENS)
      .upload(filePath, buffer, { contentType: "image/png", upsert: true });
    if (upErr) {
      void registrarImagemRun(req, { traceId, tipo, promptLen: b.prompt.length }, null, upErr.message, r.model, inicio);
      return res.status(500).json({ error: `Imagem gerada, mas falhou o upload: ${upErr.message}` });
    }
    const { data: pub } = supabase.storage.from(BUCKET_IMAGENS).getPublicUrl(filePath);
    const url = pub.publicUrl;

    void registrarImagemRun(req, { traceId, tipo, promptLen: b.prompt.length }, url, undefined, r.model, inicio);
    return res.json({ tipo, url, model: r.model });
  } catch (e: any) {
    void registrarImagemRun(req, { traceId, tipo, promptLen: b.prompt?.length || 0 }, null, e?.message, undefined, inicio);
    return res.status(500).json({ error: e?.message || "Erro inesperado ao gerar imagem." });
  }
});

/** Telemetria da geração de imagem (span em agent_runs). Fire-and-forget. */
async function registrarImagemRun(
  req: AuthenticatedRequest,
  input: { traceId: string; tipo: string; promptLen: number },
  url: string | null,
  erro: string | undefined,
  modelo: string | undefined,
  inicio: number,
) {
  try {
    const { error } = await supabase.from("agent_runs").insert({
      trace_id: input.traceId,
      agent_slug: "anuncio-imagem",
      operacao: "invoke",
      status: erro ? "erro" : "ok",
      entrada: { tipo: input.tipo, prompt_len: input.promptLen },
      saida: url ? { url } : null,
      passou: !erro,
      erros: erro ? [erro] : [],
      modelo: modelo ?? null,
      user_id: req.user?.id ?? null,
      duracao_ms: Date.now() - inicio,
      terminado_em: new Date().toISOString(),
    });
    if (error) console.error("[test-agente] registrarImagemRun:", error.message);
  } catch (e: any) {
    console.error("[test-agente] registrarImagemRun (exceção):", e?.message);
  }
}

router.post("/gerar", async (req: AuthenticatedRequest, res) => {
  const input = (req.body || {}) as { titulo?: string; ficha?: string; descricao?: string; descricaoTarefa?: string };
  try {
    const r = await gerarCopy({ titulo: input.titulo, ficha: input.ficha, descricao: input.descricao, descricaoTarefa: input.descricaoTarefa });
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
  input: { titulo?: string; ficha?: string; descricao?: string; descricaoTarefa?: string },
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
