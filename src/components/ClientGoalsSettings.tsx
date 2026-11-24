import { useEffect, useMemo, useState } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, Loader2, Search } from "lucide-react";
import { apiGet, apiPost, apiPut } from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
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
const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const monthLabel = (m: string) => `${MONTHS[Number(m.slice(5, 7)) - 1]} de ${m.slice(0, 4)}`;
const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
/** Mês anterior de um AAAA-MM. */
const prevMonth = (m: string) => monthKey(new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 2, 1));
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export default function ClientGoalsSettings() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  // Do mês corrente (São Paulo): 2 meses para trás e 12 para frente, para cadastrar metas futuras.
  const months = useMemo(() => {
    const now = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Sao_Paulo" }));
    return Array.from({ length: 15 }, (_, i) => monthKey(new Date(now.getFullYear(), now.getMonth() - 2 + i, 1)));
  }, []);
  const [month, setMonth] = useState(() => {
    const fromUrl = new URLSearchParams(window.location.search).get("mes");
    return fromUrl && /^\d{4}-(0[1-9]|1[0-2])$/.test(fromUrl) ? fromUrl : months[2];
  });
  const monthOptions = months.includes(month) ? months : [month, ...months].sort();
  const clients = useQuery<GoalClient[]>({ queryKey: ["evolucao", "clientes"], queryFn: () => apiGet("/api/evolucao/clientes") as Promise<GoalClient[]>, staleTime: 5 * 60_000 });
  type GoalsResponse = { goals: Record<string, { revenue: number | null; ads_investment: number | null; roas: number | null; tacos: number | null }> };
  const goals = useQuery<GoalsResponse>({
    queryKey: ["client-goals-list", month], queryFn: () => apiGet("/api/client-goals", { month }) as Promise<GoalsResponse>, staleTime: 0, placeholderData: keepPreviousData,
  });
  const switching = goals.isFetching && goals.isPlaceholderData;
  const [rows, setRows] = useState<Record<string, GoalRow>>({});
  const [saved, setSaved] = useState<Record<string, GoalRow>>({});
  const [search, setSearch] = useState("");
  const [saving, setSaving] = useState<string | null>(null);
  const [copying, setCopying] = useState(false);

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
      await apiPut(`/api/client-goals/${c.ownerId}`, { ...body, month });
      setSaved((s) => ({ ...s, [c.ownerId]: row }));
      queryClient.invalidateQueries({ queryKey: ["client-goals"] });
      toast({ title: "Metas salvas", description: `${c.name} · ${monthLabel(month)}` });
    } catch (error: unknown) {
      toast({ title: "Erro ao salvar", description: error instanceof Error ? error.message : "Não foi possível salvar.", variant: "destructive" });
    } finally { setSaving(null); }
  };

  const copyFromPrevious = async () => {
    const from = prevMonth(month);
    setCopying(true);
    try {
      const r = (await apiPost("/api/client-goals/copy", { from, to: month })) as { copied: number; skipped: number };
      await goals.refetch();
      toast({
        title: r.copied ? `${r.copied} ${r.copied === 1 ? "cliente copiado" : "clientes copiados"}` : "Nada para copiar",
        description: r.copied
          ? `Metas de ${monthLabel(from)} copiadas para ${monthLabel(month)}.${r.skipped ? ` ${r.skipped} já tinham meta e foram mantidos.` : ""}`
          : `${monthLabel(from)} não tem metas, ou todos os clientes já têm meta em ${monthLabel(month)}.`,
      });
    } catch (error: unknown) {
      toast({ title: "Erro ao copiar", description: error instanceof Error ? error.message : "Não foi possível copiar.", variant: "destructive" });
    } finally { setCopying(false); }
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
            <p className="text-xs text-slate-500">Cada mês tem as suas metas. Escolha o mês e preencha os clientes. Faturamento e investimento são valores do mês; ROAS é o mínimo desejado e TACOS o máximo aceito. Deixe em branco o que não tiver meta.</p>
          </div>
          <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:items-end">
            <label className="w-full space-y-1 text-xs font-medium text-slate-500 sm:w-[200px]">
              Mês
              <Select value={month} onValueChange={setMonth}>
                <SelectTrigger id="goals-settings-month" className="h-10 bg-background"><SelectValue /></SelectTrigger>
                <SelectContent>{monthOptions.map((m) => <SelectItem key={m} value={m}>{monthLabel(m)}</SelectItem>)}</SelectContent>
              </Select>
            </label>
            <Button type="button" variant="outline" className="h-10" disabled={copying || switching} onClick={copyFromPrevious} title={`Copia as metas de ${monthLabel(prevMonth(month))} só para quem ainda não tem meta neste mês`}>
              {copying ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Copy className="mr-1.5 h-4 w-4" />}Copiar de {MONTHS[Number(prevMonth(month).slice(5, 7)) - 1]}
            </Button>
            <div className="relative w-full sm:w-[220px]">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input id="goals-search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar cliente" className="h-10 pl-9" />
            </div>
          </div>
        </CardHeader>
      </Card>
      <Card className="border-slate-200 shadow-sm">
        <CardContent className={`overflow-x-auto p-0 ${switching ? "pointer-events-none opacity-50" : ""}`}>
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
