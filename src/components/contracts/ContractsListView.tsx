import { useMemo, useState } from "react";
import { Pencil, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

export interface ListContract {
  id: number; storeName: string; format: "TCV" | "MRR"; status: string;
  startDate: string; endDate: string; renewalNumber: number; renewalOutcome: string | null;
}

const date = (value: string) => value.split("-").reverse().join("/");
const kindOf = (c: ListContract) => (c.renewalNumber ? `${c.renewalNumber}ª renovação` : "Contrato inicial");
const situationOf = (c: ListContract) => `${c.status}${c.renewalOutcome === "em_negociacao" ? " · em negociação" : c.renewalOutcome === "nao_renovado" ? " · não renovado" : ""}`;
/** Busca sem diferenciar maiúsculas e acentos. */
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

type Filters = {
  q: string; format: "" | "TCV" | "MRR"; kind: "" | "inicial" | "renovacao"; situation: string;
  startFrom: string; startTo: string; endFrom: string; endTo: string;
};
const EMPTY: Filters = { q: "", format: "", kind: "", situation: "", startFrom: "", startTo: "", endFrom: "", endTo: "" };

const selectClass = "h-9 rounded-md border border-slate-200 bg-white px-2 text-sm text-slate-700";

/** Jurídico › Contratos: lista com busca por cliente e filtros por formato, tipo, início, fim e situação. */
export function ContractsListView({ contracts, onEdit }: { contracts: ListContract[]; onEdit: (id: number) => void }) {
  const [f, setF] = useState<Filters>(EMPTY);
  const set = <K extends keyof Filters>(key: K, value: Filters[K]) => setF((prev) => ({ ...prev, [key]: value }));

  const situations = useMemo(() => {
    const s = new Set<string>();
    for (const c of contracts) {
      s.add(c.status);
      if (c.renewalOutcome === "em_negociacao") s.add("em negociação");
      if (c.renewalOutcome === "nao_renovado") s.add("não renovado");
    }
    return [...s].sort((a, b) => a.localeCompare(b, "pt-BR"));
  }, [contracts]);

  const rows = useMemo(() => {
    const q = norm(f.q);
    return [...contracts]
      .filter((c) => !q || norm(c.storeName).includes(q))
      .filter((c) => !f.format || c.format === f.format)
      .filter((c) => !f.kind || (f.kind === "inicial" ? !c.renewalNumber : !!c.renewalNumber))
      .filter((c) => !f.situation || c.status === f.situation
        || (f.situation === "em negociação" && c.renewalOutcome === "em_negociacao")
        || (f.situation === "não renovado" && c.renewalOutcome === "nao_renovado"))
      .filter((c) => (!f.startFrom || c.startDate >= f.startFrom) && (!f.startTo || c.startDate <= f.startTo))
      .filter((c) => (!f.endFrom || c.endDate >= f.endFrom) && (!f.endTo || c.endDate <= f.endTo))
      .sort((a, b) => a.storeName.localeCompare(b.storeName, "pt-BR") || a.startDate.localeCompare(b.startDate));
  }, [contracts, f]);

  const active = Object.values(f).some(Boolean);

  return (
    <Card className="min-w-0 border-slate-200 shadow-sm">
      <CardContent className="space-y-4 pt-5">
        <div className="flex flex-wrap items-end gap-3">
          <label className="relative min-w-[220px] flex-1">
            <span className="sr-only">Buscar cliente</span>
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
            <Input className="h-9 pl-8" placeholder="Buscar cliente" value={f.q} onChange={(e) => set("q", e.target.value)} />
          </label>
          <label className="text-xs text-slate-500">Formato
            <select className={`${selectClass} mt-0.5 block`} value={f.format} onChange={(e) => set("format", e.target.value as Filters["format"])}>
              <option value="">Todos</option><option value="TCV">TCV</option><option value="MRR">MRR</option>
            </select>
          </label>
          <label className="text-xs text-slate-500">Tipo
            <select className={`${selectClass} mt-0.5 block`} value={f.kind} onChange={(e) => set("kind", e.target.value as Filters["kind"])}>
              <option value="">Todos</option><option value="inicial">Contrato inicial</option><option value="renovacao">Renovação</option>
            </select>
          </label>
          <label className="text-xs text-slate-500">Situação
            <select className={`${selectClass} mt-0.5 block capitalize`} value={f.situation} onChange={(e) => set("situation", e.target.value)}>
              <option value="">Todas</option>
              {situations.map((s) => <option key={s} value={s} className="capitalize">{s}</option>)}
            </select>
          </label>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <fieldset className="flex flex-wrap items-end gap-1.5">
            <legend className="text-xs text-slate-500">Início entre</legend>
            <Input type="date" aria-label="Início a partir de" className="h-9 w-40" value={f.startFrom} onChange={(e) => set("startFrom", e.target.value)} />
            <span className="pb-2 text-xs text-slate-400">e</span>
            <Input type="date" aria-label="Início até" className="h-9 w-40" value={f.startTo} onChange={(e) => set("startTo", e.target.value)} />
          </fieldset>
          <fieldset className="flex flex-wrap items-end gap-1.5">
            <legend className="text-xs text-slate-500">Fim entre</legend>
            <Input type="date" aria-label="Fim a partir de" className="h-9 w-40" value={f.endFrom} onChange={(e) => set("endFrom", e.target.value)} />
            <span className="pb-2 text-xs text-slate-400">e</span>
            <Input type="date" aria-label="Fim até" className="h-9 w-40" value={f.endTo} onChange={(e) => set("endTo", e.target.value)} />
          </fieldset>
          {active && <Button type="button" variant="ghost" size="sm" onClick={() => setF(EMPTY)}><X className="mr-1 h-4 w-4" />Limpar filtros</Button>}
          <p className="ml-auto pb-2 text-xs text-slate-500">{rows.length} de {contracts.length} contratos</p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="border-b text-xs uppercase tracking-wide text-slate-400">
              <tr><th className="pb-3 pr-3">Cliente</th><th className="pb-3 pr-3">Formato</th><th className="pb-3 pr-3">Tipo</th><th className="pb-3 pr-3">Início</th><th className="pb-3 pr-3">Fim</th><th className="pb-3 pr-3">Situação</th><th className="pb-3" /></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((c) => (
                <tr key={c.id}>
                  <td className="py-3 pr-3 font-semibold text-slate-900">{c.storeName}</td>
                  <td className="py-3 pr-3">{c.format}</td>
                  <td className="py-3 pr-3">{kindOf(c)}</td>
                  <td className="py-3 pr-3">{date(c.startDate)}</td>
                  <td className="py-3 pr-3">{date(c.endDate)}</td>
                  <td className="py-3 pr-3 capitalize">{situationOf(c)}</td>
                  <td className="py-3 text-right"><Button type="button" variant="ghost" size="icon" aria-label={`Editar contrato de ${c.storeName}`} onClick={() => onEdit(c.id)}><Pencil className="h-4 w-4" /></Button></td>
                </tr>
              ))}
              {rows.length === 0 && <tr><td colSpan={7} className="py-8 text-center text-sm text-slate-400">Nenhum contrato com esses filtros.</td></tr>}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}
