import { useState } from "react";
import { Search, Loader2, ExternalLink, CheckCircle2, XCircle, Star } from "lucide-react";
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
type Offer = {
  itemId: string; sellerId: number | null; officialStore: boolean; price: number | null; originalPrice: number | null;
  listingType: string | null; logistic: string | null; freeShipping: boolean | null; categoryId: string | null;
  categoryPath: string[] | null; isLinkItem: boolean;
};
type Result = {
  query: { kind: "product" | "gtin" | "text"; id?: string; value?: string; from?: "link" | "text" } | null;
  linkItemId: string | null;
  calls: Call[];
  match: { searched: boolean; checked: number; timedOut: boolean; found: boolean; productId: string | null };
  product: Product | null;
  offers: null | { list: Offer[]; count: number; minPrice: number | null; maxPrice: number | null; avgPrice: number | null };
  candidates: { id: string; name: string; status: string; domainId: string }[];
  totalFound: number;
  category: null | { id: string; path: string[] | null; source: string; requiredFields: { id: string; name: string }[]; otherFields: number };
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
      setData((prev) => (product && prev ? { ...res, candidates: prev.candidates, totalFound: prev.totalFound, match: prev.match } : res));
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
        <p className="mt-1 text-xs text-slate-500">Cole um link do Mercado Livre, o nome do produto ou o EAN. A busca vai na base de produtos do Mercado Livre (até 1.000 resultados) e procura o anúncio do link entre as ofertas de cada produto.</p>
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
            <p className={`mt-2 rounded-lg px-3 py-2 text-sm ${data.match.found ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-900"}`}>
              {data.match.found
                ? <>Achamos o anúncio do link (<b>{data.linkItemId}</b>) nas ofertas deste produto.</>
                : data.match.searched
                  ? <>O anúncio do link (<b>{data.linkItemId}</b>) não apareceu nas ofertas dos {data.match.checked} produtos verificados{data.match.timedOut ? " (paramos pelo tempo)" : ""}. Ele provavelmente não está ligado ao catálogo. Mostrando o produto mais parecido.</>
                  : <>Anúncio do link: <b>{data.linkItemId}</b>.</>}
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

      {data?.offers && data.offers.count > 0 && (
        <div className={card}>
          <h3 className="text-sm font-semibold text-slate-900">Anúncios deste produto ({data.offers.count})</h3>
          <div className="mt-2 grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-slate-50 p-2"><p className="text-xs text-slate-500">Menor preço</p><p className="font-semibold">{brl(data.offers.minPrice)}</p></div>
            <div className="rounded-xl bg-slate-50 p-2"><p className="text-xs text-slate-500">Preço médio</p><p className="font-semibold">{brl(data.offers.avgPrice)}</p></div>
            <div className="rounded-xl bg-slate-50 p-2"><p className="text-xs text-slate-500">Maior preço</p><p className="font-semibold">{brl(data.offers.maxPrice)}</p></div>
          </div>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b text-left text-xs text-slate-500"><th className="py-1.5 pr-3">Anúncio</th><th className="pr-3">Preço</th><th className="pr-3">Tipo</th><th className="pr-3">Envio</th><th>Categoria publicada</th></tr></thead>
              <tbody>
                {data.offers.list.map((o) => (
                  <tr key={o.itemId} className={`border-b border-slate-100 last:border-0 ${o.isLinkItem ? "bg-emerald-50 font-medium" : ""}`}>
                    <td className="py-1.5 pr-3 font-mono text-xs">{o.isLinkItem && <Star className="mr-1 inline h-3 w-3 text-emerald-600" />}{o.itemId}{o.officialStore ? " · loja oficial" : ""}</td>
                    <td className="pr-3">{brl(o.price)}{o.originalPrice ? <span className="ml-1 text-xs text-slate-400 line-through">{brl(o.originalPrice)}</span> : null}</td>
                    <td className="pr-3">{o.listingType || "—"}</td>
                    <td className="pr-3">{o.logistic || "—"}{o.freeShipping ? " · grátis" : ""}</td>
                    <td className="text-xs">{o.categoryPath?.join(" › ") || o.categoryId || "—"}</td>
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
                  <div className="mt-2">
                    <Row label="Código">{p.id}</Row>
                    <Row label="Situação">{p.status === "active" ? "Ativo" : p.status || "—"}</Row>
                    {p.buyBoxWinner && <Row label="Ganhando o catálogo">{p.buyBoxWinner.itemId} · {brl(p.buyBoxWinner.price)}</Row>}
                  </div>
                </>
              ) : <p className="mt-2 text-sm text-slate-500">Nenhum produto encontrado na base do Mercado Livre.</p>}
            </div>
            <div className={card}>
              <h3 className="text-sm font-semibold text-slate-900">Categoria em que foi publicado</h3>
              {data.category ? (
                <div className="mt-2">
                  <Row label="Categoria">{data.category.path?.join(" › ") || data.category.id}</Row>
                  <Row label="De onde veio">{data.category.source}</Row>
                  <Row label="Campos obrigatórios">{data.category.requiredFields.length}</Row>
                  <Row label="Outros campos">{data.category.otherFields}</Row>
                  {data.category.requiredFields.length > 0 && <p className="mt-2 text-xs text-slate-500">Obrigatórios: {data.category.requiredFields.map((f) => f.name).join(", ")}</p>}
                </div>
              ) : <p className="mt-2 text-sm text-slate-500">Sem anúncios ligados a este produto, então não há categoria de publicação para mostrar.</p>}
            </div>
            {data.candidates.length > 0 && (
              <div className={card}>
                <h3 className="text-sm font-semibold text-slate-900">Produtos encontrados na base ({data.candidates.length})</h3>
                <p className="mt-1 text-xs text-slate-500">Clique para ver outro produto e as ofertas dele.</p>
                <div className="mt-2 max-h-96 space-y-1 overflow-y-auto">
                  {visibleCandidates.map((c) => (
                    <button key={c.id} type="button" disabled={loading} onClick={() => run(c.id)}
                      className={`flex w-full items-center justify-between gap-3 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-slate-50 ${c.id === p?.id ? "bg-primary/10 font-medium" : ""}`}>
                      <span className="text-slate-800">{c.name}</span>
                      <span className="shrink-0 text-xs text-slate-500">{c.id === data.match.productId ? "★ anúncio do link · " : ""}{c.status === "active" ? "ativo" : c.status}</span>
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
