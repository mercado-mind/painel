import { useState } from "react";
import { Search, Loader2, ExternalLink, CheckCircle2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiGet } from "@/lib/api";

type Call = { endpoint: string; status: number; error?: string };
type Product = {
  id: string | null; name: string | null; status: string | null; domainId: string | null; permalink: string | null;
  attributes: { id: string; name: string; value: string | null }[];
  pictures: string[]; mainFeatures: string[]; description: string | null;
  buyBoxWinner: { itemId: string; price: number | null } | null;
};
type Listing = {
  id: string; title: string | null; permalink: string | null; thumbnail: string | null; price: number | null; originalPrice: number | null;
  condition: string | null; listingType: string | null; categoryId: string | null; categoryPath: string[] | null;
  catalogProductId: string | null; officialStore: boolean; seller: { id: number | null; nickname: string | null };
  logistic: string | null; freeShipping: boolean | null; stockRange: number | null; soldQuantity: number | null;
  attributes: { id: string; name: string; value: string | null }[]; foundBy: string | null; position: number | null;
};
type Result = {
  query: { kind: "product" | "gtin" | "text"; id?: string; value?: string; from?: "link" | "text" } | null;
  linkItemId: string | null;
  calls: Call[];
  listing: Listing | null;
  product: Product | null;
  productIsFromListing: boolean;
  candidates: { id: string; name: string; status: string; domainId: string }[];
  totalFound: number;
  category: null | { id: string; path: string[] | null; requiredFields: { id: string; name: string }[]; otherFields: number };
};

const brl = (v: number | null) => (v === null ? "—" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
const card = "rounded-2xl border border-slate-200 bg-white p-5";

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 border-b border-slate-100 py-1.5 text-sm last:border-0">
      <span className="text-slate-500">{label}</span>
      <span className="text-right font-medium text-slate-900">{children}</span>
    </div>
  );
}

/** Consulta ao catálogo do Mercado Livre (admin): por link, nome do produto ou EAN, com o token da Mercado Mind. */
export default function ReferenceItemLookup() {
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<Result | null>(null);
  const [showAll, setShowAll] = useState(false);

  const run = async (product?: string) => {
    if (!input.trim()) return;
    setLoading(true); setError(null);
    if (!product) { setData(null); setShowAll(false); }
    try {
      const res: Result = await apiGet("/api/reference-item", { link: input.trim(), ...(product ? { product } : {}) });
      // Ao escolher um produto da lista, mantém a lista da primeira busca.
      setData((prev) => (product && prev ? { ...res, candidates: prev.candidates, totalFound: prev.totalFound, listing: prev.listing, category: prev.category, linkItemId: prev.linkItemId } : res));
    } catch (e: any) { setError(e?.message || "Não foi possível consultar."); }
    finally { setLoading(false); }
  };

  const p = data?.product;
  const q = data?.query;
  const visibleCandidates = showAll ? data?.candidates || [] : (data?.candidates || []).slice(0, 30);
  return (
    <div className="space-y-4">
      <div className={card}>
        <h2 className="text-base font-semibold text-slate-900">Consultar catálogo do Mercado Livre</h2>
        <p className="mt-1 text-xs text-slate-500">Cole um link do Mercado Livre, o nome do produto ou o EAN. Com link, a tela procura aquele anúncio exato na busca do Mercado Livre (pelo MLB e, se precisar, pelo nome, até 1.000 resultados). A ficha técnica e as fotos vêm da base de produtos do Mercado Livre.</p>
        <form className="mt-3 flex flex-col gap-2 sm:flex-row" onSubmit={(e) => { e.preventDefault(); run(); }}>
          <Input value={input} onChange={(e) => setInput(e.target.value)} placeholder="Link, nome do produto ou EAN" className="flex-1" />
          <Button type="submit" disabled={loading || !input.trim()}>
            {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Search className="mr-2 h-4 w-4" />} Consultar
          </Button>
        </form>
        {loading && <p className="mt-2 text-xs text-slate-500">Buscando… pode levar até 1 minuto quando procura o anúncio entre muitos produtos.</p>}
        {error && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      </div>

      {data && (
        <div className={card}>
          <p className="text-sm text-slate-700">
            {q?.kind === "product" ? <>Produto de catálogo <b>{q.id}</b></> : q?.kind === "gtin" ? <>Busca pelo EAN <b>{q.value}</b></> : q ? <>Busca por <b>“{q.value}”</b>{q.from === "link" ? " (nome tirado do link)" : ""}</> : null}
            {data.totalFound > 0 && <> · {data.totalFound.toLocaleString("pt-BR")} produtos na base{data.candidates.length < data.totalFound ? ` (trouxemos ${data.candidates.length})` : ""}</>}
          </p>
          {data.linkItemId && (
            <p className={`mt-2 rounded-lg px-3 py-2 text-sm ${data.listing ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-900"}`}>
              {data.listing
                ? <>Achamos o anúncio do link (<b>{data.linkItemId}</b>) {data.listing.foundBy}{data.listing.position ? `, na posição ${data.listing.position} da busca` : ""}.</>
                : <>O anúncio do link (<b>{data.linkItemId}</b>) não apareceu na busca do Mercado Livre (nem pelo MLB, nem pelo nome, até 1.000 resultados).</>}
            </p>
          )}
          <h3 className="mt-3 text-sm font-semibold text-slate-900">O que o Mercado Livre devolveu</h3>
          <ul className="mt-2 space-y-1 text-sm">
            {data.calls.map((c, i) => (
              <li key={`${c.endpoint}-${i}`} className="flex items-start gap-2">
                {c.status >= 200 && c.status < 300 ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" /> : <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />}
                <span className="break-all font-mono text-xs text-slate-700">{c.endpoint}</span>
                <span className="shrink-0 text-xs text-slate-500">{c.status || "sem resposta"}{c.error ? ` · ${c.error}` : ""}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {data?.listing && (() => { const l = data.listing!; return (
        <div className={card}>
          <h3 className="text-sm font-semibold text-slate-900">Anúncio do link</h3>
          <div className="mt-3 flex gap-4">
            {l.thumbnail && <img src={l.thumbnail} alt="" className="h-24 w-24 shrink-0 rounded-lg border border-slate-100 object-contain" />}
            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-3">
                <p className="font-semibold text-slate-900">{l.title}</p>
                {l.permalink && <a href={l.permalink} target="_blank" rel="noreferrer" className="shrink-0 text-primary"><ExternalLink className="h-4 w-4" /></a>}
              </div>
              <p className="mt-1 text-2xl font-bold text-slate-900">{brl(l.price)}{l.originalPrice ? <span className="ml-2 text-sm font-normal text-slate-400 line-through">{brl(l.originalPrice)}</span> : null}</p>
            </div>
          </div>
          <div className="mt-3">
            <Row label="Código">{l.id}</Row>
            <Row label="Categoria publicada">{l.categoryPath?.join(" › ") || l.categoryId || "—"}</Row>
            <Row label="Tipo">{l.listingType || "—"}</Row>
            <Row label="Envio">{l.logistic || "—"}{l.freeShipping ? " · frete grátis" : ""}</Row>
            <Row label="Vendedor">{l.seller.nickname || l.seller.id || "—"}{l.officialStore ? " · loja oficial" : ""}</Row>
            <Row label="Catálogo">{l.catalogProductId || "não ligado ao catálogo"}</Row>
            {l.soldQuantity !== null && <Row label="Vendidos">{l.soldQuantity}</Row>}
          </div>
          {l.attributes.length > 0 && (
            <>
              <h4 className="mt-3 text-xs font-semibold uppercase text-slate-500">Ficha técnica do anúncio ({l.attributes.length})</h4>
              <div className="mt-1">{l.attributes.map((a) => <Row key={a.id} label={a.name}>{a.value}</Row>)}</div>
            </>
          )}
        </div>
      ); })()}

      {data && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-4">
            <div className={card}>
              <h3 className="text-sm font-semibold text-slate-900">{data.productIsFromListing ? "Produto de catálogo do anúncio" : "Produto mais parecido no catálogo"}</h3>
              {p ? (
                <>
                  <div className="mt-2 flex items-start justify-between gap-3">
                    <p className="text-base font-semibold text-slate-900">{p.name}</p>
                    {p.permalink && <a href={p.permalink} target="_blank" rel="noreferrer" className="shrink-0 text-primary"><ExternalLink className="h-4 w-4" /></a>}
                  </div>
                  <div className="mt-2">
                    <Row label="Código">{p.id}</Row>
                    <Row label="Situação">{p.status === "active" ? "Ativo" : p.status || "—"}</Row>
                    {p.buyBoxWinner && <Row label="Ganhando o catálogo">{p.buyBoxWinner.itemId} · {brl(p.buyBoxWinner.price)}</Row>}
                  </div>
                </>
              ) : <p className="mt-2 text-sm text-slate-500">Nenhum produto encontrado na base do Mercado Livre.</p>}
            </div>
            {data.category && (
              <div className={card}>
                <h3 className="text-sm font-semibold text-slate-900">Campos da categoria publicada</h3>
                <div className="mt-2">
                  <Row label="Categoria">{data.category.path?.join(" › ") || data.category.id}</Row>
                  <Row label="Campos obrigatórios">{data.category.requiredFields.length}</Row>
                  <Row label="Outros campos">{data.category.otherFields}</Row>
                </div>
                {data.category.requiredFields.length > 0 && <p className="mt-2 text-xs text-slate-500">Obrigatórios: {data.category.requiredFields.map((f) => f.name).join(", ")}</p>}
              </div>
            )}
            {data.candidates.length > 0 && (
              <div className={card}>
                <h3 className="text-sm font-semibold text-slate-900">Produtos encontrados na base ({data.candidates.length})</h3>
                <p className="mt-1 text-xs text-slate-500">Clique para ver outro produto e as ofertas dele.</p>
                <div className="mt-2 max-h-96 space-y-1 overflow-y-auto">
                  {visibleCandidates.map((c) => (
                    <button key={c.id} type="button" disabled={loading} onClick={() => run(c.id)}
                      className={`flex w-full items-center justify-between gap-3 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-slate-50 ${c.id === p?.id ? "bg-primary/10 font-medium" : ""}`}>
                      <span className="text-slate-800">{c.name}</span>
                      <span className="shrink-0 text-xs text-slate-500">{c.status === "active" ? "ativo" : c.status}</span>
                    </button>
                  ))}
                </div>
                {!showAll && data.candidates.length > 30 && <Button variant="ghost" size="sm" className="mt-2" onClick={() => setShowAll(true)}>Mostrar todos ({data.candidates.length})</Button>}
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
