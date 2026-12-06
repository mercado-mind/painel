// [TESTE] Página isolada de homologação para testar o agente de criação de anúncio.
// Rota: /testando-agente. Pode apagar este arquivo + a rota no App.tsx depois.
import { useEffect, useState } from "react";
import { apiGet, apiPost } from "@/lib/api";

type Validacao = { campo: string; ok: boolean; detalhe: string };
type Copy = { titulos: string[]; caldas_longas: string[]; descricao: string; palavras_chave: string[] };
type Resp = {
  copy: Copy | null;
  validacao: { ok: boolean; itens: Validacao[] } | null;
  usage: { input: number; output: number; usd: number } | null;
  model: string;
  error?: string;
};

type TipoPeca = "capa" | "beneficios" | "objecoes" | "coringa" | "ambientada" | "conexao";
type PromptPeca = { tipo: TipoPeca; titulo: string; prompt: string };
type ImgStatus = { estado: "pendente" | "gerando" | "ok" | "erro"; url?: string; erro?: string };
type ImgConfig = { hasOpenAI: boolean; promptModel: string; imageModel: string; size: string; quality: string };

export default function TestandoAgente() {
  const [titulo, setTitulo] = useState("");
  const [ficha, setFicha] = useState("");
  const [descricao, setDescricao] = useState("");
  const [descricaoTarefa, setDescricaoTarefa] = useState("");
  // Um trace por anúncio: texto + imagem gravam sob o mesmo id → custo completo = SUM(trace).
  const uid = () =>
    (globalThis.crypto as any)?.randomUUID?.() || `t-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const [traceId, setTraceId] = useState<string>(() => uid());

  // ---- Copy ----
  const [loading, setLoading] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [res, setRes] = useState<Resp | null>(null);

  // ---- Imagem ----
  const [fotoBase64, setFotoBase64] = useState<string | null>(null);
  const [fotoNome, setFotoNome] = useState<string>("");
  const [imgCfg, setImgCfg] = useState<ImgConfig | null>(null);
  const [imgLoading, setImgLoading] = useState(false);
  const [imgErro, setImgErro] = useState<string | null>(null);
  const [pecas, setPecas] = useState<PromptPeca[]>([]);
  const [imagens, setImagens] = useState<Record<string, ImgStatus>>({});

  // Re-disparar Fase 2 (copy + publicação) de uma tarefa já processada, reaproveitando as imagens.
  const [rdTaskId, setRdTaskId] = useState("");
  const [rdLoading, setRdLoading] = useState(false);
  const [rdMsg, setRdMsg] = useState<string | null>(null);
  const redisparar = async () => {
    if (!rdTaskId.trim()) return;
    setRdLoading(true); setRdMsg(null);
    try {
      const r = (await apiPost("/api/test-agente/anuncio/redispatch", { taskId: rdTaskId.trim() })) as { conta?: string; imagens?: number; traceId?: string };
      setRdMsg(`✅ Re-disparado: ${r.conta} · ${r.imagens} imagens · trace ${String(r.traceId || "").slice(0, 8)}. Acompanhe o status da tarefa no ClickUp.`);
    } catch (e) {
      setRdMsg(`❌ ${e instanceof Error ? e.message : "Falha ao re-disparar"}`);
    } finally {
      setRdLoading(false);
    }
  };

  useEffect(() => {
    apiGet("/api/test-agente/imagens/status").then((c) => setImgCfg(c as ImgConfig)).catch(() => {});
  }, []);

  const gerar = async () => {
    setLoading(true); setErro(null); setRes(null);
    try {
      const r = (await apiPost("/api/test-agente/gerar", { titulo, ficha, descricao, descricaoTarefa, traceId })) as Resp;
      if (r?.error) setErro(r.error);
      setRes(r);
    } catch (e: any) {
      setErro(e?.data?.error || e?.message || "Falha ao gerar.");
      if (e?.data) setRes(e.data);
    } finally {
      setLoading(false);
    }
  };

  const onFoto = (file?: File) => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { setImgErro("Foto muito grande. Use até 5 MB."); return; }
    setImgErro(null);
    setFotoNome(file.name);
    const reader = new FileReader();
    reader.onload = () => setFotoBase64(String(reader.result || ""));
    reader.readAsDataURL(file);
  };

  // Gera 1 imagem (usada no fluxo e no "Regerar" por peça).
  const gerarUma = async (p: PromptPeca, traceId: string) => {
    setImagens((s) => ({ ...s, [p.tipo]: { estado: "gerando" } }));
    try {
      const r = (await apiPost("/api/test-agente/imagens/gerar", {
        tipo: p.tipo, prompt: p.prompt, imagemBase64: fotoBase64, traceId,
      })) as { url?: string; error?: string };
      if (r?.url) setImagens((s) => ({ ...s, [p.tipo]: { estado: "ok", url: r.url } }));
      else setImagens((s) => ({ ...s, [p.tipo]: { estado: "erro", erro: r?.error || "Falha" } }));
    } catch (e: any) {
      setImagens((s) => ({ ...s, [p.tipo]: { estado: "erro", erro: e?.data?.error || e?.message || "Falha" } }));
    }
  };

  const gerarImagens = async () => {
    if (!fotoBase64) { setImgErro("Anexe a foto de capa primeiro."); return; }
    setImgLoading(true); setImgErro(null); setPecas([]); setImagens({});
    try {
      // Etapa 1 — 6 prompts
      const r = (await apiPost("/api/test-agente/imagens/prompts", {
        titulo, ficha, descricao, descricaoTarefa, imagemBase64: fotoBase64, traceId,
      })) as { prompts: PromptPeca[]; error?: string };
      if (!r?.prompts?.length) { setImgErro(r?.error || "O agente não devolveu os prompts."); return; }
      setPecas(r.prompts);
      if (r.error) setImgErro(r.error); // parcial, mas segue com o que veio
      const init: Record<string, ImgStatus> = {};
      r.prompts.forEach((p) => (init[p.tipo] = { estado: "pendente" }));
      setImagens(init);

      // Etapa 2 — 6 imagens, uma a uma (mesma foto como referência), sob o mesmo trace do anúncio
      for (const p of r.prompts) {
        if (!p.prompt) { setImagens((s) => ({ ...s, [p.tipo]: { estado: "erro", erro: "Sem prompt" } })); continue; }
        await gerarUma(p, traceId);
      }
    } catch (e: any) {
      setImgErro(e?.data?.error || e?.message || "Falha ao gerar imagens.");
    } finally {
      setImgLoading(false);
    }
  };

  const Chip = ({ ok }: { ok: boolean }) => (
    <span className={`ml-2 rounded-full px-2 py-0.5 text-xs font-bold ${ok ? "bg-green-100 text-green-700" : "bg-red-100 text-red-700"}`}>
      {ok ? "OK" : "FORA"}
    </span>
  );

  // Campos do produto. Aparecem nas duas frentes (texto e imagem) e compartilham
  // o mesmo estado — preenche uma vez, serve para as duas.
  const camposProduto = () => (
    <div className="space-y-4">
      {/* Fonte prioritária: o que o cliente escreveu na tarefa. Manda sobre as demais. */}
      <label className="flex flex-col gap-1">
        <span className="text-sm font-semibold text-indigo-700">★ Descrição da tarefa (cliente) — prioridade máxima</span>
        <textarea value={descricaoTarefa} onChange={(e) => setDescricaoTarefa(e.target.value)} rows={2}
          className="rounded-xl border-2 border-indigo-200 p-3 text-sm" placeholder="O que o cliente escreveu ao abrir a tarefa. Em caso de conflito, isto vence o anúncio. Ex.: 'o pedal é o grosso, não o fino'." />
      </label>
      <div className="grid gap-4 md:grid-cols-3">
        <label className="flex flex-col gap-1">
          <span className="text-sm font-semibold text-slate-700">Título do anúncio</span>
          <textarea value={titulo} onChange={(e) => setTitulo(e.target.value)} rows={3}
            className="rounded-xl border border-slate-300 p-3 text-sm" placeholder="Ex.: Pegador Inox Multiuso 20cm" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-sm font-semibold text-slate-700">Ficha técnica</span>
          <textarea value={ficha} onChange={(e) => setFicha(e.target.value)} rows={3}
            className="rounded-xl border border-slate-300 p-3 text-sm" placeholder="Material, medidas, cor, usos..." />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-sm font-semibold text-slate-700">Descrição do anúncio</span>
          <textarea value={descricao} onChange={(e) => setDescricao(e.target.value)} rows={3}
            className="rounded-xl border border-slate-300 p-3 text-sm" placeholder="Texto do anúncio (vem do link): benefícios, diferenciais, uso..." />
        </label>
      </div>
    </div>
  );

  return (
    <div className="mx-auto max-w-5xl p-6">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">Testando Agente · Criação de Anúncio</h1>
        <p className="text-sm text-slate-500">Ambiente de homologação. Os campos de produto (título, ficha, descrição) valem para as duas frentes — preencha uma vez e use no texto e nas imagens.</p>
      </div>

      {/* ============ RE-DISPARAR FASE 2 ============ */}
      <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50/60 p-4">
        <div className="mb-1 text-sm font-bold text-slate-900">Re-disparar Fase 2 (copy + publicação)</div>
        <p className="mb-3 text-xs text-slate-500">Reaproveita as imagens já geradas da tarefa e roda de novo só a copy + publicação (para re-testar o prompt sem refazer imagens).</p>
        <div className="flex flex-wrap items-center gap-2">
          <input
            value={rdTaskId}
            onChange={(e) => setRdTaskId(e.target.value)}
            placeholder="ID da tarefa no ClickUp (ex.: 17tqamfdk70)"
            className="flex-1 min-w-[220px] rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <button onClick={redisparar} disabled={rdLoading || !rdTaskId.trim()}
            className="rounded-lg bg-amber-600 px-5 py-2 text-sm font-bold text-white disabled:opacity-50">
            {rdLoading ? "Re-disparando..." : "Re-disparar"}
          </button>
        </div>
        {rdMsg && <div className="mt-3 rounded-lg border border-slate-200 bg-white p-3 text-sm text-slate-700">{rdMsg}</div>}
      </div>

      {/* ============ TEXTO ============ */}
      <h2 className="mt-4 mb-2 text-lg font-bold text-slate-900">1 · Texto (título, cauda longa, descrição)</h2>
      {camposProduto()}
      <button onClick={gerar} disabled={loading}
        className="mt-4 rounded-xl bg-slate-900 px-6 py-3 font-bold text-white disabled:opacity-50">
        {loading ? "Gerando..." : "Gerar texto com o agente"}
      </button>

      {erro && <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{erro}</div>}

      {res?.copy && (
        <div className="mt-6 space-y-6">
          {res.validacao && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div className="mb-2 font-bold">Validação {res.validacao.ok ? "✅ tudo certo" : "⚠️ ajustar"}</div>
              <ul className="grid gap-1 text-sm md:grid-cols-2">
                {res.validacao.itens.map((v, i) => (
                  <li key={i} className="flex items-center">
                    <span className="text-slate-600">{v.campo}:</span>
                    <span className="ml-1 text-slate-500">{v.detalhe}</span>
                    <Chip ok={v.ok} />
                  </li>
                ))}
              </ul>
            </div>
          )}

          <section>
            <h3 className="mb-2 font-bold text-slate-800">Títulos (máx. 60)</h3>
            <ul className="space-y-2">
              {res.copy.titulos.map((t, i) => (
                <li key={i} className="rounded-lg border border-slate-200 p-3 text-sm">
                  {t} <span className="text-xs text-slate-400">· {[...t].length} car.</span>
                  <Chip ok={[...t].length <= 60} />
                </li>
              ))}
            </ul>
          </section>

          <section>
            <h3 className="mb-2 font-bold text-slate-800">Caudas longas (100–120, só palavras-chave)</h3>
            <ul className="space-y-2">
              {res.copy.caldas_longas.map((t, i) => (
                <li key={i} className="rounded-lg border border-slate-200 p-3 text-sm">
                  {t} <span className="text-xs text-slate-400">· {[...t].length} car.</span>
                  <Chip ok={[...t].length >= 100 && [...t].length <= 120} />
                </li>
              ))}
            </ul>
          </section>

          <section>
            <h3 className="mb-2 font-bold text-slate-800">Descrição</h3>
            <pre className="whitespace-pre-wrap rounded-lg border border-slate-200 p-4 text-sm text-slate-800">{res.copy.descricao}</pre>
          </section>

          <section>
            <h3 className="mb-2 font-bold text-slate-800">Palavras-chave (10)</h3>
            <div className="flex flex-wrap gap-2">
              {res.copy.palavras_chave.map((k, i) => (
                <span key={i} className="rounded-full bg-slate-100 px-3 py-1 text-sm">{k}</span>
              ))}
            </div>
          </section>

          {res.usage && (
            <div className="text-xs text-slate-400">
              Modelo: {res.model} · entrada {res.usage.input} tok · saída {res.usage.output} tok · custo ~US$ {res.usage.usd.toFixed(6)}
            </div>
          )}
        </div>
      )}

      {/* ============ IMAGEM ============ */}
      <hr className="my-10 border-slate-200" />
      <h2 className="mb-1 text-lg font-bold text-slate-900">2 · Imagens (Estrutura de Fotos · 6 peças)</h2>
      <p className="mb-3 text-sm text-slate-500">
        A imagem usa os três campos abaixo <b>+</b> a foto de capa. O agente lê tudo, escreve os 6 prompts e gera as 6 peças usando a sua foto como referência. (Os campos são os mesmos da parte de texto — se já preencheu lá, já estão aqui.)
      </p>

      <div className="mb-4">{camposProduto()}</div>

      {imgCfg && (
        <div className={`mb-4 rounded-xl border p-3 text-sm ${imgCfg.hasOpenAI ? "border-green-200 bg-green-50 text-green-800" : "border-amber-200 bg-amber-50 text-amber-800"}`}>
          {imgCfg.hasOpenAI
            ? <>Chave OpenAI detectada ✅ · modelo imagem <b>{imgCfg.imageModel}</b> · {imgCfg.size} · qualidade {imgCfg.quality}</>
            : <>Chave OpenAI <b>não encontrada</b> no ambiente. Cadastre <code>OPENAI_API_KEY_IA_ANUNCIO</code> no Preview para gerar imagens.</>}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-4">
        <label className="cursor-pointer rounded-xl border border-dashed border-slate-400 px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50">
          {fotoNome ? `Trocar foto (${fotoNome})` : "Anexar foto de capa"}
          <input type="file" accept="image/*" className="hidden" onChange={(e) => onFoto(e.target.files?.[0])} />
        </label>
        {fotoBase64 && <img src={fotoBase64} alt="capa" className="h-20 w-20 rounded-lg border border-slate-200 object-contain" />}
        <button onClick={gerarImagens} disabled={imgLoading || !fotoBase64 || (imgCfg ? !imgCfg.hasOpenAI : false)}
          className="rounded-xl bg-indigo-600 px-6 py-3 font-bold text-white disabled:opacity-50">
          {imgLoading ? "Gerando imagens..." : "Gerar 6 imagens"}
        </button>
      </div>

      {imgErro && <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{imgErro}</div>}

      {pecas.length > 0 && (
        <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {pecas.map((p) => {
            const st = imagens[p.tipo] || { estado: "pendente" as const };
            return (
              <div key={p.tipo} className="rounded-xl border border-slate-200 p-3">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-sm font-bold text-slate-800">{p.titulo}</span>
                  <span className="text-xs text-slate-400">{st.estado}</span>
                </div>
                <div className="flex aspect-square items-center justify-center overflow-hidden rounded-lg bg-slate-50">
                  {st.estado === "ok" && st.url
                    ? <img src={st.url} alt={p.titulo} className="h-full w-full object-contain" />
                    : st.estado === "gerando"
                      ? <span className="text-sm text-slate-400">gerando…</span>
                      : st.estado === "erro"
                        ? <span className="px-2 text-center text-xs text-red-600">{st.erro}</span>
                        : <span className="text-sm text-slate-300">aguardando</span>}
                </div>
                <div className="mt-2 flex items-center gap-2">
                  {st.estado === "ok" && st.url && (
                    <a href={st.url} target="_blank" rel="noreferrer" className="text-xs font-semibold text-indigo-600 hover:underline">abrir</a>
                  )}
                  {(st.estado === "erro" || st.estado === "ok") && (
                    <button onClick={() => gerarUma(p, traceId)} className="text-xs font-semibold text-slate-500 hover:underline">regerar</button>
                  )}
                </div>
                <details className="mt-2">
                  <summary className="cursor-pointer text-xs text-slate-400">ver prompt</summary>
                  <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap rounded bg-slate-50 p-2 text-[11px] text-slate-600">{p.prompt}</pre>
                </details>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
