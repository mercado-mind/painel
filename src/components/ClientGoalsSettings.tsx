import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Search } from "lucide-react";
import { apiGet, apiPut } from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";

interface GoalClient { ownerId: string; name: string; plan: string | null }
type GoalRow = { revenue: string; ads_investment: string; roas: string; tacos: string };
const EMPTY: GoalRow = { revenue: "", ads_investment: "", roas: "", tacos: "" };
const FIELDS: Array<{ key: keyof GoalRow; label: string; hint: string; prefix?: string; suffix?: string }> = [
  { key: "revenue", label: "Faturamento", hint: "do mês", prefix: "R$" },
  { key: "ads_investment", label: "Investimento em Ads", hint: "do mês", prefix: "R$" },
  { key: "roas", label: "ROAS", hint: "mínimo", suffix: "x" },
  { key: "tacos", label: "TACOS", hint: "máximo", suffix: "%" },
];
/** Formata enquanto digita: pontos de milhar e vírgula decimal (100000 -> 100.000; 1234,5 -> 1.234,5). */
const fmtBR = (raw: string) => {
  const clean = raw.replace(/[^\d,]/g, "");
  const [intPart, ...rest] = clean.split(",");
  const int = intPart.replace(/^0+(?=\d)/, "").replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return rest.length ? `${int || "0"},${rest.join("").slice(0, 2)}` : int;
};
const toStr = (v: number | null | undefined) => (v === null || v === undefined ? "" : fmtBR(String(v).replace(".", ",")));
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export default function ClientGoalsSettings() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const clients = useQuery<GoalClient[]>({ queryKey: ["evolucao", "clientes"], queryFn: () => apiGet("/api/evolucao/clientes") as Promise<GoalClient[]>, staleTime: 5 * 60_000 });
  const goals = useQuery<{ goals: Record<string, { revenue: number | null; ads_investment: number | null; roas: number | null; tacos: number | null }> }>({
    queryKey: ["client-goals-list"], queryFn: () => apiGet("/api/client-goals") as any, staleTime: 60_000,
  });
  const [rows, setRows] = useState<Record<string, GoalRow>>({});
  const [saved, setSaved] = useState<Record<string, GoalRow>>({});
  const [search, setSearch] = useState("");
  const [saving, setSaving] = useState<string | null>(null);

  useEffect(() => {
    if (!goals.data) return;
    const base: Record<string, GoalRow> = {};
    for (const [id, g] of Object.entries(goals.data.goals)) base[id] = { revenue: toStr(g.revenue), ads_investment: toStr(g.ads_investment), roas: toStr(g.roas), tacos: toStr(g.tacos) };
    setRows(base); setSaved(base);
  }, [goals.data]);

  const list = useMemo(() => (clients.data || []).filter((c) => !search || norm(c.name).includes(norm(search))), [clients.data, search]);
  const changed = (id: string) => JSON.stringify(rows[id] || EMPTY) !== JSON.stringify(saved[id] || EMPTY);
  const set = (id: string, key: keyof GoalRow, value: string) => setRows((r) => ({ ...r, [id]: { ...(r[id] || EMPTY), [key]: fmtBR(key === "roas" || key === "tacos" ? value.replace(/\./g, ",") : value) } }));

  const save = async (c: GoalClient) => {
    const row = rows[c.ownerId] || EMPTY;
    const body = Object.fromEntries(FIELDS.map((f) => [f.key, row[f.key] === "" ? null : row[f.key].replace(/\./g, "").replace(",", ".")]));
    setSaving(c.ownerId);
    try {
      await apiPut(`/api/client-goals/${c.ownerId}`, body);
      setSaved((s) => ({ ...s, [c.ownerId]: row }));
      queryClient.invalidateQueries({ queryKey: ["client-goals"] });
      toast({ title: "Metas salvas", description: c.name });
    } catch (error: unknown) {
      toast({ title: "Erro ao salvar", description: error instanceof Error ? error.message : "Não foi possível salvar.", variant: "destructive" });
    } finally { setSaving(null); }
  };

  if (clients.isLoading || goals.isLoading) return <div className="flex min-h-[300px] items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-blue-600" /></div>;
  const err = (clients.error || goals.error) as Error | null;
  if (err) return <Card className="border-red-200 bg-red-50"><CardContent className="p-5 text-sm text-red-700">{err.message}</CardContent></Card>;

  return (
    <div className="space-y-4">
      <Card className="border-slate-200 shadow-sm">
        <CardHeader className="gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <CardTitle className="text-base">Configurar metas</CardTitle>
            <p className="text-xs text-slate-500">Metas mensais de cada cliente ativo. Faturamento e investimento são valores do mês; ROAS é o mínimo desejado e TACOS o máximo aceito. Deixe em branco o que não tiver meta.</p>
          </div>
          <div className="relative w-full sm:w-[260px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input id="goals-search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar cliente" className="pl-9" />
          </div>
        </CardHeader>
      </Card>
      <Card className="border-slate-200 shadow-sm">
        <CardContent className="overflow-x-auto p-0">
          <table className="w-full min-w-[860px] text-sm">
            <thead>
              <tr className="border-b bg-slate-50 text-left text-xs font-semibold text-slate-500">
                <th className="px-4 py-3">Cliente</th>
                {FIELDS.map((f) => <th key={f.key} className="px-3 py-3">{f.label} <span className="font-normal text-slate-400">({f.hint})</span></th>)}
                <th className="px-4 py-3 text-right"><span className="sr-only">Salvar</span></th>
              </tr>
            </thead>
            <tbody>
              {list.map((c) => {
                const row = rows[c.ownerId] || EMPTY;
                const dirty = changed(c.ownerId);
                return (
                  <tr key={c.ownerId} className="border-b last:border-0 hover:bg-slate-50/60">
                    <td className="px-4 py-2.5 font-medium text-slate-900">{c.name}</td>
                    {FIELDS.map((f) => (
                      <td key={f.key} className="px-3 py-2.5">
                        <div className="flex items-center gap-1.5">
                          {f.prefix && <span className="text-xs text-slate-400">{f.prefix}</span>}
                          <Input id={`goal-${c.ownerId}-${f.key}`} inputMode="decimal" value={row[f.key]} onChange={(e) => set(c.ownerId, f.key, e.target.value)}
                            onKeyDown={(e) => { if (e.key === "Enter" && dirty) save(c); }} placeholder="—" className="h-9 w-[120px] text-right tabular-nums" aria-label={`${f.label} de ${c.name}`} />
                          {f.suffix && <span className="text-xs text-slate-400">{f.suffix}</span>}
                        </div>
                      </td>
                    ))}
                    <td className="px-4 py-2.5 text-right">
                      <Button size="sm" variant={dirty ? "default" : "outline"} disabled={!dirty || saving === c.ownerId} onClick={() => save(c)}>
                        {saving === c.ownerId && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}{dirty ? "Salvar" : "Salvo"}
                      </Button>
                    </td>
                  </tr>
                );
              })}
              {!list.length && <tr><td colSpan={6} className="px-4 py-10 text-center text-sm text-slate-500">Nenhum cliente encontrado.</td></tr>}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
