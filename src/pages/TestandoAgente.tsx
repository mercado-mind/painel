// [TESTE] Página isolada de homologação para testar o agente de criação de anúncio.
// Rota: /testando-agente. Pode apagar este arquivo + a rota no App.tsx depois.
import { useState } from "react";
import { apiPost } from "@/lib/api";

type Validacao = { campo: string; ok: boolean; detalhe: string };
type Copy = { titulos: string[]; caldas_longas: string[]; descricao: string; palavras_chave: string[] };
type Resp = {
  copy: Copy | null;
  validacao: { ok: boolean; itens: Validacao[] } | null;
  usage: { input: number; output: number; usd: number } | null;
  model: string;
  error?: string;
};

export default function TestandoAgente() {
  const [titulo, setTitulo] = useState("");
  const [ficha, setFicha] = useState("");
  const [descricao, setDescricao] = useState("");
  const [loading, setLoading] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [res, setRes] = useState<Resp | null>(null);

  const gerar = async () => {
    setLoading(true); setErro(null); setRes(null);
    try {
      const r = (await apiPost("/api/test-agente/gerar", { titulo, ficha, descricao })) as Resp;
      if (r?.error) setErro(r.error);
      setRes(r);
    } catch (e: any) {
      setErro(e?.data?.error || e?.message || "Falha ao gerar.");
      if (e?.data) setRes(e.data);
    } finally {
      setLoading(false);
    }
  };

  const Chip = ({ ok }: { ok: boolean }) => (
    <span className={`ml-2 rounded-full px-2 py-0.5 text-xs font-bold ${ok ? "bg-green-100 text-green-700" : "bg-red-100 text-red-700"}`}>
      {ok ? "OK" : "FORA"}
    </span>
  );

  return (
    <div className="mx-auto max-w-5xl p-6">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">Testando Agente · Criação de Anúncio</h1>
        <p className="text-sm text-slate-500">Ambiente de homologação — só para testar a geração de título, cauda longa e descrição. Preencha o que tiver e clique em Gerar.</p>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <label className="flex flex-col gap-1">
          <span className="text-sm font-semibold text-slate-700">Título / nome do produto</span>
          <textarea value={titulo} onChange={(e) => setTitulo(e.target.value)} rows={3}
            className="rounded-xl border border-slate-300 p-3 text-sm" placeholder="Ex.: Tênis Mizuno Space 6 Masculino" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-sm font-semibold text-slate-700">Ficha técnica</span>
          <textarea value={ficha} onChange={(e) => setFicha(e.target.value)} rows={3}
            className="rounded-xl border border-slate-300 p-3 text-sm" placeholder="Marca, gênero, cor, material, tamanhos, usos..." />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-sm font-semibold text-slate-700">Descrição / observações</span>
          <textarea value={descricao} onChange={(e) => setDescricao(e.target.value)} rows={3}
            className="rounded-xl border border-slate-300 p-3 text-sm" placeholder="Qualquer detalhe extra que queira incluir" />
        </label>
      </div>

      <button onClick={gerar} disabled={loading}
        className="mt-4 rounded-xl bg-slate-900 px-6 py-3 font-bold text-white disabled:opacity-50">
        {loading ? "Gerando..." : "Gerar com o agente"}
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
            <h2 className="mb-2 font-bold text-slate-800">Títulos (máx. 60)</h2>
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
            <h2 className="mb-2 font-bold text-slate-800">Caudas longas (100–120, só palavras-chave)</h2>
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
            <h2 className="mb-2 font-bold text-slate-800">Descrição</h2>
            <pre className="whitespace-pre-wrap rounded-lg border border-slate-200 p-4 text-sm text-slate-800">{res.copy.descricao}</pre>
          </section>

          <section>
            <h2 className="mb-2 font-bold text-slate-800">Palavras-chave (10)</h2>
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
    </div>
  );
}
