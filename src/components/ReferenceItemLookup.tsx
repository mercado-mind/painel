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
type Result = {
  query: { kind: "product" | "gtin" | "text"; id?: string; value?: string; from?: "link" | "text" };
  calls: Call[];
  product: Product | null;
  candidates: { id: string; name: string; status: string; domainId: string }[];
  category: null | { id: string; name: string | null; domainName: string | null; requiredFields: { id: string; name: string }[]; otherFields: number };
};

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 border-b border-slate-100 py-1.5 text-sm last:border-0">
      <span className="text-slate-500">{label}</span>
      <span className="text-right font-medium text-slate-900">{children}</span>
    </div>
  );
}

const card = "rounded-2xl border border-slate-200 bg-white p-5";

/** Consulta ao catálogo do Mercado Livre (admin): por link, nome do produto ou EAN, com o token da Mercado Mind. */
export default function ReferenceItemLookup() {
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<Result | null>(null);

  const run = async () => {
    if (!input.trim()) return;
    setLoading(true); setError(null); setData(null);
    try { setData(await apiGet("/api/reference-item", { link: input.trim() })); }
    catch (e: any) { setError(e?.message || "Não foi possível consultar."); }
    finally { setLoading(false); }
  };

  const p = data?.product;
  const q = data?.query;
  return (
    <div className="space-y-4">
      <div className={card}>
        <h2 className="text-base font-semibold text-slate-900">Consultar catálogo do Mercado Livre</h2>
        <p className="mt-1 text-xs text-slate-500">Cole um link do Mercado Livre, o nome do produto ou o EAN. A busca é na base de produtos do Mercado Livre (ficha técnica, fotos e categoria). Anúncio de outro vendedor não pode ser lido pela API.</p>
        <form className="mt-3 flex flex-col gap-2 sm:flex-row" onSubmit={(e) => { e.preventDefault(); run(); }}>
          <Input value={input} onChange={(e) => setInput(e.target.value)} placeholder="Link, nome do produto ou EAN" className="flex-1" />
          <Button type="submit" disabled={loading || !input.trim()}>
            {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Search className="mr-2 h-4 w-4" />} Consultar
          </Button>
        </form>
        {error && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      </div>

      {data && (
        <div className={card}>
          <p className="text-sm text-slate-700">
            {q?.kind === "product" ? <>Produto de catálogo <b>{q.id}</b></> : q?.kind === "gtin" ? <>Busca pelo EAN <b>{q.value}</b></> : <>Busca por <b>“{q?.value}”</b>{q?.from === "link" ? " (nome tirado do link)" : ""}</>}
          </p>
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
                    <Row label="Domínio">{p.domainId || "—"}</Row>
                    {p.buyBoxWinner && <Row label="Ganhando o catálogo">{p.buyBoxWinner.itemId}{p.buyBoxWinner.price ? ` · ${p.buyBoxWinner.price.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}` : ""}</Row>}
                  </div>
                </>
              ) : <p className="mt-2 text-sm text-slate-500">Nenhum produto encontrado na base do Mercado Livre. Nesse caso a ficha técnica sai dos campos da categoria, preenchidos com os dados do cliente.</p>}
            </div>
            {data.candidates.length > 1 && (
              <div className={card}>
                <h3 className="text-sm font-semibold text-slate-900">Outros produtos encontrados ({data.candidates.length})</h3>
                <div className="mt-2">{data.candidates.map((c) => <Row key={c.id} label={c.name}>{c.status === "active" ? "ativo" : c.status}</Row>)}</div>
              </div>
            )}
            {p && p.pictures.length > 0 && (
              <div className={card}>
                <h3 className="text-sm font-semibold text-slate-900">Fotos ({p.pictures.length})</h3>
                <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {p.pictures.map((u) => <a key={u} href={u} target="_blank" rel="noreferrer"><img src={u} alt="" className="aspect-square w-full rounded-lg border border-slate-100 object-contain" /></a>)}
                </div>
              </div>
            )}
          </div>
          <div className="space-y-4">
            <div className={card}>
              <h3 className="text-sm font-semibold text-slate-900">Categoria sugerida</h3>
              {data.category ? (
                <>
                  <div className="mt-2">
                    <Row label="Categoria">{data.category.name || data.category.id}</Row>
                    <Row label="Domínio">{data.category.domainName || "—"}</Row>
                    <Row label="Campos obrigatórios">{data.category.requiredFields.length}</Row>
                    <Row label="Outros campos">{data.category.otherFields}</Row>
                  </div>
                  {data.category.requiredFields.length > 0 && <p className="mt-2 text-xs text-slate-500">Obrigatórios: {data.category.requiredFields.map((f) => f.name).join(", ")}</p>}
                </>
              ) : <p className="mt-2 text-sm text-slate-500">Sem sugestão de categoria.</p>}
            </div>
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
