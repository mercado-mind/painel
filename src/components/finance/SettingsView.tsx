import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { HelpButton } from "@/components/HelpDialog";
import { HELP } from "@/lib/sectionHelp";
import { apiGet, apiPost } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useSaver } from "./PaymentsCostsViews";

interface TaxRow { id?: number; effectiveMonth: string; rate: number; changedBy?: string | null; createdAt?: string | null; updatedAt?: string | null }
type Resp = { currentTaxRate: number; month: string; taxRates: TaxRow[] };

const pct = (rate: number) => `${(Math.round(rate * 10000) / 100).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;
const monthLabel = (d: string) => (d.startsWith("2000-") ? "desde o início" : `a partir de ${d.slice(5, 7)}/${d.slice(0, 4)}`);
const when = (iso?: string | null) => (iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—");

/** Financeiro › Configurações: alíquota de imposto com vigência por mês. */
export function SettingsView() {
  const query = useQuery<Resp>({ queryKey: ["finance", "settings"], queryFn: () => apiGet("/api/finance/settings") as Promise<Resp> });
  const { saving, run } = useSaver();
  const [form, setForm] = useState<{ ratePct: string; effectiveMonth: string } | null>(null);
  if (query.isLoading) return <div className="flex min-h-[200px] items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-blue-600" /></div>;
  if (!query.data) return <p className="text-sm text-red-600">{(query.error as Error)?.message || "Erro ao carregar as configurações."}</p>;
  const data = query.data;
  const f = form || { ratePct: String(Math.round(data.currentTaxRate * 10000) / 100), effectiveMonth: data.month };
  const save = async () => {
    const value = Number(String(f.ratePct).replace(",", "."));
    if (!window.confirm(`Imposto de ${value}% a partir de ${f.effectiveMonth.slice(5, 7)}/${f.effectiveMonth.slice(0, 4)}? Os meses anteriores continuam com a alíquota deles.`)) return;
    if (await run(() => apiPost("/api/finance/settings/tax-rate", { ratePct: value, effectiveMonth: f.effectiveMonth }), "Imposto atualizado: DRE, Central e projeções já usam o novo valor")) setForm(null);
  };
  return (
    <div className="space-y-5">
      <Card className="min-w-0 border-slate-200 shadow-sm">
        <CardHeader><CardTitle className="flex items-center gap-1 text-base">Imposto sobre a receita<HelpButton title="Imposto" help={HELP["fin.settings.tax"]} /></CardTitle><p className="text-xs text-slate-500">Hoje: <b>{pct(data.currentTaxRate)}</b>. Mudar vale a partir do mês escolhido; meses anteriores não mudam.</p></CardHeader>
        <CardContent className="grid max-w-md gap-3 sm:grid-cols-2">
          <div><Label htmlFor="tax-pct">Alíquota (%)</Label><Input id="tax-pct" type="number" step="0.01" min={0} max={99} value={f.ratePct} onChange={(e) => setForm({ ...f, ratePct: e.target.value })} /></div>
          <div><Label htmlFor="tax-month">Vale a partir de</Label><Input id="tax-month" type="month" value={f.effectiveMonth} onChange={(e) => setForm({ ...f, effectiveMonth: e.target.value })} /></div>
          <div className="sm:col-span-2"><Button type="button" disabled={saving || !f.ratePct || !f.effectiveMonth} onClick={save}>Salvar</Button></div>
        </CardContent>
      </Card>
      <Card className="min-w-0 border-slate-200 shadow-sm">
        <CardHeader><CardTitle className="text-base">Histórico</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full min-w-[480px] text-left text-sm">
            <thead className="border-b text-xs uppercase tracking-wide text-slate-400"><tr><th className="pb-2 pr-3">Vigência</th><th className="pb-2 pr-3">Alíquota</th><th className="pb-2 pr-3">Alterado por</th><th className="pb-2">Quando</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {data.taxRates.map((r) => <tr key={r.effectiveMonth}><td className="py-2 pr-3">{monthLabel(r.effectiveMonth)}</td><td className="py-2 pr-3 font-medium">{pct(r.rate)}</td><td className="py-2 pr-3">{r.changedBy || "—"}</td><td className="py-2">{when(r.updatedAt || r.createdAt)}</td></tr>)}
              {data.taxRates.length === 0 && <tr><td colSpan={4} className="py-2 text-slate-400">Usando o padrão de 6%.</td></tr>}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
