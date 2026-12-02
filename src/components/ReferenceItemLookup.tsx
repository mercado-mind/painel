import { useState } from "react";
import { Search, Loader2, ExternalLink, CheckCircle2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiGet } from "@/lib/api";

type Call = { endpoint: string; status: number; error?: string };
type Result = {
  target: { kind: string; id: string };
  calls: Call[];
  item: null | {
    id: string; title: string | null; permalink: string | null; status: string | null;
    price: number | null; originalPrice: number | null; condition: string | null; listingType: string | null;
    category: { id: string | null; path: string[] | null }; catalogProductId: string | null;
    stock: { value: number | null; range: string | null }; soldQuantity: number | null;
    shipping: { freeShipping: boolean | null; logisticType: string | null };
    saleTerms: { name: string; value: string }[];
    attributes: { id: string; name: string; value: string | null }[];
    variations: { id: number; price: number | null; combination: string }[];
    pictures: string[];
    seller: { id: number | null; nickname?: string | null; reputation?: string | null; powerSeller?: string | null };
    description: string | null;
  };
};

const brl = (v: number | null) => (v === null ? "—" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
const LISTING: Record<string, string> = { gold_pro: "Premium", gold_special: "Clássico" };
const LOGISTIC: Record<string, string> = { fulfillment: "Full", cross_docking: "Coleta", drop_off: "Agência", self_service: "Flex", xd_drop_off: "Agência" };

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 border-b border-slate-100 py-1.5 text-sm last:border-0">
      <span className="text-slate-500">{label}</span>
      <span className="text-right font-medium text-slate-900">{children}</span>
    </div>
  );
}

/** Consultar anúncio por link (admin): lê anúncio de concorrente pela API do Mercado Livre, com o token da Mercado Mind. */
export default function ReferenceItemLookup() {
  const [link, setLink] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<Result | null>(null);

  const run = async () => {
    if (!link.trim()) return;
    setLoading(true); setError(null); setData(null);
    try { setData(await apiGet("/api/reference-item", { link: link.trim() })); }
    catch (e: any) { setError(e?.message || "Não foi possível consultar."); }
    finally { setLoading(false); }
  };

  const it = data?.item;
  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="text-base font-semibold text-slate-900">Consultar anúncio por link</h2>
        <p className="mt-1 text-xs text-slate-500">Cole o link de qualquer anúncio do Mercado Livre, inclusive de concorrente. A consulta usa a conta da Mercado Mind.</p>
        <form className="mt-3 flex flex-col gap-2 sm:flex-row" onSubmit={(e) => { e.preventDefault(); run(); }}>
          <Input value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://www.mercadolivre.com.br/…" className="flex-1" />
          <Button type="submit" disabled={loading || !link.trim()}>
            {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Search className="mr-2 h-4 w-4" />} Consultar
          </Button>
        </form>
        {error && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      </div>

      {data && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-semibold text-slate-900">O que o Mercado Livre devolveu ({data.target.id})</h3>
          <ul className="mt-2 space-y-1 text-sm">
            {data.calls.map((c) => (
              <li key={c.endpoint} className="flex items-start gap-2">
                {c.status >= 200 && c.status < 300 ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" /> : <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />}
                <span className="font-mono text-xs text-slate-700">{c.endpoint}</span>
                <span className="text-xs text-slate-500">{c.status || "sem resposta"}{c.error ? ` · ${c.error}` : ""}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {it && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="flex items-start justify-between gap-3">
                <h3 className="text-base font-semibold text-slate-900">{it.title || it.id}</h3>
                {it.permalink && <a href={it.permalink} target="_blank" rel="noreferrer" className="shrink-0 text-primary"><ExternalLink className="h-4 w-4" /></a>}
              </div>
              <div className="mt-3">
                <Row label="Preço">{brl(it.price)}{it.originalPrice ? <span className="ml-2 text-xs text-slate-400 line-through">{brl(it.originalPrice)}</span> : null}</Row>
                <Row label="Tipo">{LISTING[it.listingType || ""] || it.listingType || "—"}</Row>
                <Row label="Condição">{it.condition === "new" ? "Novo" : it.condition || "—"}</Row>
                <Row label="Categoria">{it.category.path?.join(" › ") || it.category.id || "—"}</Row>
                <Row label="Catálogo">{it.catalogProductId || "não"}</Row>
                <Row label="Estoque">{it.stock.range ? `${it.stock.range} (faixa)` : it.stock.value ?? "—"}</Row>
                <Row label="Vendidos">{it.soldQuantity ?? "não informado"}</Row>
                <Row label="Frete">{it.shipping.freeShipping ? "Grátis" : "Pago"} · {LOGISTIC[it.shipping.logisticType || ""] || it.shipping.logisticType || "—"}</Row>
                {it.saleTerms.map((t) => <Row key={t.name} label={t.name}>{t.value}</Row>)}
                <Row label="Vendedor">{it.seller.nickname || it.seller.id || "—"}{it.seller.reputation ? ` · ${it.seller.reputation}` : ""}{it.seller.powerSeller ? ` · ${it.seller.powerSeller}` : ""}</Row>
              </div>
            </div>
            {it.pictures.length > 0 && (
              <div className="rounded-2xl border border-slate-200 bg-white p-5">
                <h3 className="text-sm font-semibold text-slate-900">Fotos ({it.pictures.length})</h3>
                <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {it.pictures.map((p) => <a key={p} href={p} target="_blank" rel="noreferrer"><img src={p} alt="" className="aspect-square w-full rounded-lg border border-slate-100 object-contain" /></a>)}
                </div>
              </div>
            )}
            {it.variations.length > 0 && (
              <div className="rounded-2xl border border-slate-200 bg-white p-5">
                <h3 className="text-sm font-semibold text-slate-900">Variações ({it.variations.length})</h3>
                <div className="mt-2">{it.variations.map((v) => <Row key={v.id} label={v.combination || String(v.id)}>{brl(v.price)}</Row>)}</div>
              </div>
            )}
          </div>
          <div className="space-y-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <h3 className="text-sm font-semibold text-slate-900">Ficha técnica ({it.attributes.filter((a) => a.value).length})</h3>
              <div className="mt-2">{it.attributes.filter((a) => a.value).map((a) => <Row key={a.id} label={a.name}>{a.value}</Row>)}</div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <h3 className="text-sm font-semibold text-slate-900">Descrição</h3>
              <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">{it.description || "Não veio descrição."}</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
