import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, Loader2, Pencil, Trash2 } from "lucide-react";
import { apiDelete, apiGet, apiPut } from "@/lib/api";
import { HelpButton } from "@/components/HelpDialog";
import { HELP } from "@/lib/sectionHelp";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MonthPicker } from "@/components/MonthPicker";
import { OperationalTeamCard } from "./OperationalTeamCard";

type Key = "revenueGoal" | "revenueSuperGoal" | "cplGoal" | "leadsGoal" | "meetingsGoal" | "noShowGoalPct" | "adSpendGoal" | "renewalGoalPct";
type Goal = Record<Key, number | null> & { month: string; changedBy: string | null; updatedAt: string | null };
interface LogRow { id: number; action: string; month: string; before: Record<string, number | null> | null; after: Record<string, number | null> | null; changed_by: string | null; created_at: string }
interface Resp { month: string; goals: Goal[]; stages: { meeting: string; noShow: string }; knownStages: string[]; log: LogRow[] }

const FIELDS: Array<{ key: Key; label: string; hint: string; unit: "brl" | "int" | "pct"; step: string }> = [
  { key: "revenueGoal", label: "Meta de faturamento (R$)", hint: "Primeira marca da barra", unit: "brl", step: "0.01" },
  { key: "revenueSuperGoal", label: "Super meta (R$)", hint: "Segunda marca, mais à frente", unit: "brl", step: "0.01" },
  { key: "leadsGoal", label: "Leads gerados", hint: "Leads novos no CRM no mês", unit: "int", step: "1" },
  { key: "cplGoal", label: "Custo por lead máximo (R$)", hint: "Investido ÷ leads", unit: "brl", step: "0.01" },
  { key: "adSpendGoal", label: "Investimento em tráfego (R$)", hint: "Verba do mês na Meta", unit: "brl", step: "0.01" },
  { key: "meetingsGoal", label: "Reuniões agendadas", hint: "Negócios que caem na etapa", unit: "int", step: "1" },
  { key: "noShowGoalPct", label: "No-show máximo (%)", hint: "% das reuniões agendadas", unit: "pct", step: "0.1" },
  { key: "renewalGoalPct", label: "Renovação do mês (%)", hint: "% dos contratos que vencem", unit: "pct", step: "0.1" },
];
const LABEL = Object.fromEntries(FIELDS.map((f) => [f.key, f.label.replace(/ \((R\$|%)\)$/, "")]));
const fmt = (unit: string, v: number | null | undefined) => (v === null || v === undefined ? "—" : unit === "brl" ? v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }) : unit === "pct" ? `${v.toLocaleString("pt-BR")}%` : v.toLocaleString("pt-BR"));
const monthTitle = (m: string) => { const t = new Date(`${m.slice(0, 7)}-15T12:00:00`).toLocaleDateString("pt-BR", { month: "long", year: "numeric" }); return t.charAt(0).toUpperCase() + t.slice(1); };
const when = (iso?: string | null) => (iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—");
const prevMonth = (m: string) => { const [y, mo] = m.split("-").map(Number); return mo === 1 ? `${y - 1}-12` : `${y}-${String(mo - 1).padStart(2, "0")}`; };
const empty = () => Object.fromEntries(FIELDS.map((f) => [f.key, ""])) as Record<Key, string>;
const toForm = (g?: Goal | null) => Object.fromEntries(FIELDS.map((f) => [f.key, g?.[f.key] === null || g?.[f.key] === undefined ? "" : String(g[f.key])])) as Record<Key, string>;

/** Configurações › Meta: meta de cada mês + etapas do CRM que contam. */
export function GoalsSettingsView() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const query = useQuery<Resp>({ queryKey: ["goals", "settings"], queryFn: () => apiGet("/api/goals/settings") as Promise<Resp> });
  const [month, setMonth] = useState<string | null>(null);
  const [form, setForm] = useState<Record<Key, string>>(empty());
  const [stages, setStages] = useState<{ meeting: string; noShow: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const data = query.data;
  const current = month || data?.month || "";
  const existing = data?.goals.find((g) => g.month === current) || null;

  useEffect(() => { if (data) setForm(toForm(data.goals.find((g) => g.month === current))); }, [data, current]);

  const run = async (action: () => Promise<unknown>, ok: string) => {
    try {
      setSaving(true);
      await action();
      toast({ title: ok });
      await queryClient.invalidateQueries({ queryKey: ["goals"] });
      return true;
    } catch (error: unknown) {
      toast({ title: "Não foi possível salvar", description: error instanceof Error ? error.message : "", variant: "destructive" });
      return false;
    } finally { setSaving(false); }
  };

  if (query.isLoading) return <div className="flex min-h-[200px] items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-blue-600" /></div>;
  if (!data) return <p className="text-sm text-red-600">{(query.error as Error)?.message || "Erro ao carregar as metas."}</p>;

  const st = stages || data.stages;
  const known = new Set(data.knownStages.map((s) => s.toLowerCase()));
  const save = () => run(() => apiPut(`/api/goals/settings/month/${current}`, Object.fromEntries(FIELDS.map((f) => [f.key, form[f.key] === "" ? null : Number(form[f.key])]))), `Meta de ${monthTitle(current)} salva`);
  const copyPrevious = () => {
    const prev = data.goals.find((g) => g.month === prevMonth(current));
    if (!prev) { toast({ title: `Não há meta em ${monthTitle(prevMonth(current))} para copiar` }); return; }
    setForm(toForm(prev));
    toast({ title: `Copiado de ${monthTitle(prev.month)}`, description: "Revise e clique em Salvar." });
  };
  const remove = async () => {
    if (!existing || !window.confirm(`Excluir a meta de ${monthTitle(current)}? Os outros meses não mudam.`)) return;
    if (await run(() => apiDelete(`/api/goals/settings/month/${current}`), "Meta excluída")) setForm(empty());
  };
  const ACTION: Record<string, string> = { criou: "Criou", editou: "Editou", excluiu: "Excluiu" };
  const changes = (l: LogRow) => FIELDS.filter((f) => (l.before?.[f.key] ?? null) !== (l.after?.[f.key] ?? null))
    .map((f) => `${LABEL[f.key]}: ${fmt(f.unit, l.before?.[f.key])} → ${fmt(f.unit, l.after?.[f.key])}`);

  return (
    <div className="space-y-5">
      <Card className="min-w-0 border-slate-200 shadow-sm">
        <CardHeader>
          <CardTitle className="flex items-center gap-1 text-base">Meta do mês<HelpButton title="Metas" help={HELP["goal.settings"]} /></CardTitle>
          <p className="text-xs text-slate-500">Cada mês tem a sua meta. Mudar um mês não altera os outros. Deixe vazio o que não tiver meta.</p>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-end gap-2">
            <div><Label htmlFor="goal-month" className="mb-1 block">Mês</Label><MonthPicker id="goal-month" value={current} onChange={setMonth} /></div>
            <Button type="button" variant="outline" onClick={copyPrevious}><Copy className="mr-1 h-4 w-4" />Copiar do mês anterior</Button>
            <span className="text-xs text-slate-500">{existing ? `Meta cadastrada · ${existing.changedBy || "—"} · ${when(existing.updatedAt)}` : "Sem meta neste mês ainda"}</span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {FIELDS.map((f) => (
              <div key={f.key}>
                <Label htmlFor={`goal-${f.key}`}>{f.label}</Label>
                <Input id={`goal-${f.key}`} type="number" inputMode="decimal" step={f.step} min={0} max={f.unit === "pct" ? 100 : undefined} value={form[f.key]} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} />
                <p className="mt-0.5 text-[11px] text-slate-500">{f.hint}</p>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" disabled={saving} onClick={save}>Salvar meta de {monthTitle(current)}</Button>
            {existing && <Button type="button" variant="outline" className="text-red-600" disabled={saving} onClick={remove}><Trash2 className="mr-1 h-4 w-4" />Excluir</Button>}
          </div>
        </CardContent>
      </Card>

      <Card className="min-w-0 border-slate-200 shadow-sm">
        <CardHeader>
          <CardTitle className="text-base">Etapas do CRM que contam</CardTitle>
          <p className="text-xs text-slate-500">Quando um negócio cai nessa etapa no DataCrazy, conta 1 no mês. Vale para todos os meses.</p>
        </CardHeader>
        <CardContent className="grid max-w-xl gap-3 sm:grid-cols-2">
          <datalist id="crm-stages">{data.knownStages.map((s) => <option key={s} value={s} />)}</datalist>
          <div>
            <Label htmlFor="stage-meeting">Reunião agendada</Label>
            <Input id="stage-meeting" list="crm-stages" value={st.meeting} onChange={(e) => setStages({ ...st, meeting: e.target.value })} />
            {!known.has(st.meeting.toLowerCase()) && <p className="mt-0.5 text-[11px] text-amber-700">Nenhum negócio está nessa etapa hoje. Confira o nome no CRM.</p>}
          </div>
          <div>
            <Label htmlFor="stage-noshow">No-show</Label>
            <Input id="stage-noshow" list="crm-stages" value={st.noShow} onChange={(e) => setStages({ ...st, noShow: e.target.value })} />
            {!known.has(st.noShow.toLowerCase()) && <p className="mt-0.5 text-[11px] text-amber-700">Nenhum negócio está nessa etapa hoje. Se ela ainda não existe no CRM, crie no funil para o no-show começar a contar.</p>}
          </div>
          <div className="sm:col-span-2"><Button type="button" variant="outline" disabled={saving || !stages} onClick={async () => { if (await run(() => apiPut("/api/goals/settings/stages", st), "Etapas salvas")) setStages(null); }}>Salvar etapas</Button></div>
        </CardContent>
      </Card>

      <OperationalTeamCard />

      <Card className="min-w-0 border-slate-200 shadow-sm">
        <CardHeader><CardTitle className="text-base">Metas cadastradas</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto">
          {data.goals.length === 0 ? <p className="text-sm text-slate-500">Nenhuma meta cadastrada ainda.</p> : (
            <table className="w-full min-w-[900px] text-left text-sm">
              <thead className="border-b text-xs uppercase tracking-wide text-slate-400"><tr><th className="pb-2 pr-3">Mês</th>{FIELDS.map((f) => <th key={f.key} className="pb-2 pr-3">{LABEL[f.key]}</th>)}<th className="pb-2" /></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {data.goals.map((g) => (
                  <tr key={g.month} className={g.month === current ? "bg-blue-50/50" : undefined}>
                    <td className="whitespace-nowrap py-2 pr-3 font-medium">{monthTitle(g.month)}</td>
                    {FIELDS.map((f) => <td key={f.key} className="whitespace-nowrap py-2 pr-3">{fmt(f.unit, g[f.key])}</td>)}
                    <td className="py-2 text-right"><Button type="button" variant="ghost" size="icon" className="h-8 w-8" aria-label={`Editar meta de ${monthTitle(g.month)}`} onClick={() => { setMonth(g.month); window.scrollTo({ top: 0, behavior: "smooth" }); }}><Pencil className="h-4 w-4" /></Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>

      {data.log.length > 0 && (
        <Card className="min-w-0 border-slate-200 shadow-sm">
          <CardHeader><CardTitle className="text-base">Registro de mudanças</CardTitle></CardHeader>
          <CardContent>
            <ul className="divide-y divide-slate-100 text-sm">
              {data.log.map((l) => (
                <li key={l.id} className="py-2">
                  <span className="font-medium">{ACTION[l.action] || l.action}</span> · {monthTitle(l.month)}
                  {changes(l).length > 0 && <span className="block text-xs text-slate-600">{changes(l).join(" · ")}</span>}
                  <span className="block text-xs text-slate-500">{l.changed_by || "—"} · {when(l.created_at)}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
