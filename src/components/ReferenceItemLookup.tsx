import { useState } from "react";
import { Search, Loader2, ExternalLink, CheckCircle2, XCircle, MinusCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiGet } from "@/lib/api";

type Call = { label: string; endpoint: string; status: number; error?: string; results?: number; total?: number; queryType?: string | null };
type Product = {
  id: string | null; name: string | null; status: string | null; domainId: string | null; permalink: string | null;
  attributes: { id: string; name: string; value: string | null }[];
  pictures: string[]; mainFeatures: string[]; description: string | null;
  buyBoxWinner: null | {
    itemId: string; price: number | null; originalPrice: number | null; categoryId: string | null; sellerId: number | null;
    listingType: string | null; logistic: string | null; freeShipping: boolean | null;
  };
  priceRange: null | { min: number | null; max: number | null };
  childrenIds: string[]; parentId: string | null;
};
type Result = {
  query: { kind: "product" | "gtin" | "text"; id?: string; value?: string; from?: "link" | "text" } | null;
  linkItemId: string | null; linkUserProduct: string | null;
  calls: Call[];
  product: Product | null;
  winnerCategoryPath: string[] | null;
  productFoundBy: string[];
  candidates: { id: string; name: string; status: string; domainId: string; foundBy: string[] }[];
  category: null | { id: string; name: string | null; domainName: string | null; source: string; requiredFields: { id: string; name: string }[]; otherFields: number };
};

const brl = (v: number | null | undefined) => (v === null || v === undefined ? "—" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
const card = "rounded-2xl border border-slate-200 bg-white p-5";

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 border-b border-slate-100 py-1.5 text-sm last:border-0">
      <span className="text-slate-500">{label}</span>
      <span className="text-right font-medium text-slate-900">{children}</span>
    </div>
  );
}

function StatusIcon({ c }: { c: Call }) {
  if (c.status < 200 || c.status >= 300) return <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />;
  if (c.results === 0) return <MinusCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />;
  return <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />;
}

/** Buscador de produtos do Mercado Livre (admin): testa os formatos de busca da documentação com o que foi colado. */
export default function ReferenceItemLookup() {
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<Result | null>(null);

  const run = async (product?: string) => {
    if (!input.trim()) return;
    setLoading(true); setError(null);
    if (!product) setData(null);
    try {
      const res: Result = await apiGet("/api/reference-item", { link: input.trim(), ...(product ? { product } : {}) });
      // Ao escolher um produto da lista, mantém os formatos testados e a lista da primeira busca.
      setData((prev) => (product && prev ? { ...res, calls: [...prev.calls, ...res.calls], candidates: prev.candidates, category: prev.category, linkItemId: prev.linkItemId, linkUserProduct: prev.linkUserProduct, query: prev.query } : res));
    } catch (e: any) { setError(e?.message || "Não foi possível consultar."); }
    finally { setLoading(false); }
  };

  const p = data?.product;
  const q = data?.query;
  const w = p?.buyBoxWinner;
  return (
    <div className="space-y-4">
      <div className={card}>
        <h2 className="text-base font-semibold text-slate-900">Consultar catálogo do Mercado Livre</h2>
        <p className="mt-1 text-xs text-slate-500">Cole um link, o nome do produto, o EAN ou um código (MLB, MLBU, part number). A tela testa os formatos do Buscador de produtos do Mercado Livre e mostra o que cada um devolveu.</p>
        <form className="mt-3 flex flex-col gap-2 sm:flex-row" onSubmit={(e) => { e.preventDefault(); run(); }}>
          <Input value={input} onChange={(e) => setInput(e.target.value)} placeholder="Link, nome, EAN ou código" className="flex-1" />
          <Button type="submit" disabled={loading || !input.trim()}>
            {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Search className="mr-2 h-4 w-4" />} Consultar
          </Button>
        </form>
        {error && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      </div>

      {data && (
        <div className={card}>
          <p className="text-sm text-slate-700">
            {q?.kind === "product" ? <>Produto de catálogo <b>{q.id}</b></> : q?.kind === "gtin" ? <>EAN <b>{q.value}</b></> : q ? <>Nome: <b>“{q.value}”</b>{q.from === "link" ? " (tirado do link)" : ""}</> : null}
            {data.linkItemId && <> · anúncio <b>{data.linkItemId}</b></>}
            {data.linkUserProduct && <> · produto do vendedor <b>{data.linkUserProduct}</b></>}
          </p>
          <h3 className="mt-3 text-sm font-semibold text-slate-900">Formatos de busca testados</h3>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b text-left text-xs text-slate-500"><th className="py-1.5 pr-3">Formato</th><th className="pr-3">Resposta</th><th className="pr-3">Achou</th><th>Tipo reconhecido</th></tr></thead>
              <tbody>
                {data.calls.map((c, i) => (
                  <tr key={`${c.endpoint}-${i}`} className="border-b border-slate-100 align-top last:border-0">
                    <td className="py-1.5 pr-3">
                      <div className="flex gap-2"><StatusIcon c={c} /><div><p className="text-slate-800">{c.label}</p><p className="break-all font-mono text-[11px] text-slate-400">{c.endpoint}</p></div></div>
                    </td>
                    <td className="pr-3 text-xs">{c.status || "sem resposta"}{c.error ? ` · ${c.error}` : ""}</td>
                    <td className="pr-3 text-xs">{c.results !== undefined ? `${c.results}${c.total && c.total > c.results ? ` de ${c.total.toLocaleString("pt-BR")}` : ""}` : "—"}</td>
                    <td className="text-xs">{c.queryType || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {data && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-4">
            <div className={card}>
              <h3 className="text-sm font-semibold text-slate-900">Produto no catálogo</h3>
              {p ? (
                <>
                  <div className="mt-2 flex items-start justify-between gap-3">
                    <p className="text-base font-semibold text-slate-900">{p.name}</p>
                    {p.permalink && <a href={p.permalink} target="_blank" rel="noreferrer" className="shrink-0 text-primary"><ExternalLink className="h-4 w-4" /></a>}
                  </div>
                  {data.productFoundBy.length > 0 && <p className="mt-1 text-xs text-slate-500">Achado por: {data.productFoundBy.join(", ")}</p>}
                  <div className="mt-2">
                    <Row label="Código">{p.id}</Row>
                    <Row label="Situação">{p.status === "active" ? "Ativo" : p.status || "—"}</Row>
                    <Row label="Domínio">{p.domainId || "—"}</Row>
                    {p.childrenIds.length > 0 && <Row label="Produtos filhos">{p.childrenIds.length} (este é um produto pai)</Row>}
                  </div>
                </>
              ) : <p className="mt-2 text-sm text-slate-500">Nenhum produto encontrado na base do Mercado Livre.</p>}
            </div>

            {w && (
              <div className={card}>
                <h3 className="text-sm font-semibold text-slate-900">Anúncio que ganha o catálogo</h3>
                <p className="mt-2 text-2xl font-bold text-slate-900">{brl(w.price)}{w.originalPrice ? <span className="ml-2 text-sm font-normal text-slate-400 line-through">{brl(w.originalPrice)}</span> : null}</p>
                <div className="mt-2">
                  <Row label="Anúncio">{w.itemId}</Row>
                  <Row label="Categoria publicada">{data.winnerCategoryPath?.join(" › ") || w.categoryId || "—"}</Row>
                  <Row label="Tipo">{w.listingType || "—"}</Row>
                  <Row label="Envio">{w.logistic || "—"}{w.freeShipping ? " · frete grátis" : ""}</Row>
                  {p?.priceRange && <Row label="Faixa de preço no catálogo">{brl(p.priceRange.min)} a {brl(p.priceRange.max)}</Row>}
                </div>
              </div>
            )}

            {data.category && (
              <div className={card}>
                <h3 className="text-sm font-semibold text-slate-900">Categoria indicada pelo Mercado Livre</h3>
                <p className="mt-1 text-xs text-slate-500">É a categoria que o Mercado Livre indica para o nome. A categoria em que um anúncio foi publicado só aparece quando há anúncio ganhando o catálogo.</p>
                <div className="mt-2">
                  <Row label="Categoria">{data.category.name || data.category.id}</Row>
                  <Row label="Domínio">{data.category.domainName || "—"}</Row>
                  <Row label="Campos obrigatórios">{data.category.requiredFields.length}</Row>
                  <Row label="Outros campos">{data.category.otherFields}</Row>
                </div>
                {data.category.requiredFields.length > 0 && <p className="mt-2 text-xs text-slate-500">Obrigatórios: {data.category.requiredFields.map((f) => f.name).join(", ")}</p>}
              </div>
            )}

            {data.candidates.length > 0 && (
              <div className={card}>
                <h3 className="text-sm font-semibold text-slate-900">Produtos encontrados ({data.candidates.length})</h3>
                <p className="mt-1 text-xs text-slate-500">Clique para ver outro produto.</p>
                <div className="mt-2 max-h-96 space-y-1 overflow-y-auto">
                  {data.candidates.map((c) => (
                    <button key={c.id} type="button" disabled={loading} onClick={() => run(c.id)}
                      className={`flex w-full items-center justify-between gap-3 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-slate-50 ${c.id === p?.id ? "bg-primary/10 font-medium" : ""}`}>
                      <span className="text-slate-800">{c.name}</span>
                      <span className="shrink-0 text-right text-xs text-slate-500">{c.foundBy.join(", ")} · {c.status === "active" ? "ativo" : c.status}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
          <div className="space-y-4">
            {p && p.pictures.length > 0 && (
              <div className={card}>
                <h3 className="text-sm font-semibold text-slate-900">Fotos ({p.pictures.length})</h3>
                <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {p.pictures.map((u) => <a key={u} href={u} target="_blank" rel="noreferrer"><img src={u} alt="" className="aspect-square w-full rounded-lg border border-slate-100 object-contain" /></a>)}
                </div>
              </div>
            )}
            {p && p.attributes.length > 0 && (
              <div className={card}>
                <h3 className="text-sm font-semibold text-slate-900">Ficha técnica do catálogo ({p.attributes.length})</h3>
                <div className="mt-2">{p.attributes.map((a) => <Row key={a.id} label={a.name}>{a.value}</Row>)}</div>
              </div>
            )}
            {p && (p.description || p.mainFeatures.length > 0) && (
              <div className={card}>
                <h3 className="text-sm font-semibold text-slate-900">Descrição do catálogo</h3>
                {p.mainFeatures.length > 0 && <ul className="mt-2 list-disc pl-5 text-sm text-slate-700">{p.mainFeatures.map((f) => <li key={f}>{f}</li>)}</ul>}
                {p.description && <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">{p.description}</p>}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
