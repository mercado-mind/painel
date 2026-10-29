import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bot, Loader2 } from "lucide-react";
import { apiGet, apiPut } from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { HelpButton } from "@/components/HelpDialog";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

type Check = { key: string; label: string; description: string; ml_query: string | null; enabled: boolean; creates_task: boolean; threshold: Record<string, number> | null; updated_by: string | null; updated_at: string };
type Resp = { checks: Check[]; lastRun: string | null; lastRunDay: string | null; counts: Record<string, { items: number; accounts: number }> };

const THRESHOLD_LABELS: Record<string, string> = { health_below: "Saúde abaixo de (0 a 1)", diff_above: "Diferença acima de (R$)", max_items: "Máx. de anúncios por conta (0 = todos)" };
const dateTime = (iso: string | null) => (iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—");

/** Gestão operacional › Configurações › Robô: o que o robô diário consulta e se cria tarefa. */
export function RobotSettingsView() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const q = useQuery<Resp>({ queryKey: ["robot-settings"], queryFn: () => apiGet("/api/robot-settings") as Promise<Resp> });
  const [saving, setSaving] = useState<string | null>(null);
  const save = async (key: string, patch: Partial<Check>) => {
    try {
      setSaving(key);
      await apiPut(`/api/robot-settings/${key}`, patch);
      await qc.invalidateQueries({ queryKey: ["robot-settings"] });
    } catch (e: unknown) {
      toast({ title: "Não foi possível salvar", description: e instanceof Error ? e.message : "", variant: "destructive" });
    } finally { setSaving(null); }
  };
  if (q.isLoading) return <div className="flex min-h-[200px] items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-blue-600" /></div>;
  if (!q.data) return <p className="text-sm text-red-600">{(q.error as Error)?.message || "Erro ao carregar."}</p>;
  const master = q.data.checks.find((c) => c.key === "ROBOT_MASTER");
  const checks = q.data.checks.filter((c) => c.key !== "ROBOT_MASTER");
  const masterOn = !!master?.enabled;
  return (
    <div className="space-y-5">
      <Card className={cn("border-2 shadow-sm", masterOn ? "border-emerald-300 bg-emerald-50/40" : "border-slate-300 bg-slate-50")}>
        <CardContent className="flex flex-wrap items-center justify-between gap-4 p-5">
          <div className="flex items-start gap-3">
            <Bot className={cn("mt-0.5 h-6 w-6", masterOn ? "text-emerald-600" : "text-slate-400")} />
            <div>
              <p className="flex items-center gap-1 text-base font-semibold text-slate-900">Robô {masterOn ? "ativo" : "desativado"}
                <HelpButton title="Robô ativo / desativado" help={{ what: "Liga ou desliga o robô diário inteiro.", how: "Todo dia às 03h o robô confere este botão antes de qualquer coisa. Desligado, ele encerra sem consultar o Mercado Livre e sem criar tarefas.", source: "Configuração do painel.", limits: "Ligado, ele roda só as verificações marcadas abaixo." }} /></p>
              <p className="text-xs text-slate-500">Última rodada: {dateTime(q.data.lastRun)} · roda todo dia às 03h (Railway)</p>
            </div>
          </div>
          <div className="flex items-center gap-2"><span className="text-sm text-slate-600">{masterOn ? "Ligado" : "Desligado"}</span>
            <Switch aria-label="Robô ativo" checked={masterOn} disabled={saving === "ROBOT_MASTER"} onCheckedChange={(v) => save("ROBOT_MASTER", { enabled: v })} /></div>
        </CardContent>
      </Card>

      <Card className={cn("border-slate-200 shadow-sm", !masterOn && "opacity-70")}>
        <CardHeader><CardTitle className="text-base">O que o robô consulta</CardTitle>
          <p className="text-xs text-slate-500">Desligado = não consulta. "Cria tarefa" desligado = só registra no painel, sem tarefa no ClickUp.</p></CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-left text-sm">
            <thead className="border-b text-xs uppercase tracking-wide text-slate-400">
              <tr><th className="pb-3 pr-3">Verificação</th><th className="pb-3 pr-3">Ligado</th><th className="pb-3 pr-3">Cria tarefa no ClickUp</th><th className="pb-3 pr-3">Limites</th><th className="pb-3 text-right">Última rodada</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {checks.map((c) => {
                const count = q.data!.counts[c.key];
                return (
                  <tr key={c.key} className={cn(!c.enabled && "text-slate-400")}>
                    <td className="py-3 pr-3"><div className="flex items-center gap-1 font-medium text-slate-900">{c.label}
                      <HelpButton title={c.label} help={{ what: c.description, how: c.threshold ? `Usa os limites ao lado (${Object.entries(c.threshold).map(([k, v]) => `${THRESHOLD_LABELS[k] || k}: ${v}`).join("; ")}).` : "Sem limite: entra todo anúncio que o Mercado Livre marcar.", source: `Mercado Livre: ${c.ml_query || "—"}.`, limits: c.creates_task ? "Cria tarefa no ClickUp para clientes de Gestão (sem repetir as que já estão abertas)." : "Só registra no painel (sem tarefa no ClickUp)." }} /></div>
                      <p className="text-xs text-slate-500">{c.description}</p></td>
                    <td className="py-3 pr-3"><Switch aria-label={`Ligar ${c.label}`} checked={c.enabled} disabled={saving === c.key} onCheckedChange={(v) => save(c.key, { enabled: v })} /></td>
                    <td className="py-3 pr-3"><Switch aria-label={`Criar tarefa: ${c.label}`} checked={c.creates_task} disabled={saving === c.key || !c.enabled} onCheckedChange={(v) => save(c.key, { creates_task: v })} /></td>
                    <td className="py-3 pr-3">{c.threshold ? <div className="space-y-1">{Object.entries(c.threshold).map(([k, v]) => (
                      <label key={k} className="flex items-center gap-2 text-xs text-slate-600">{THRESHOLD_LABELS[k] || k}
                        <Input type="number" step="any" min={0} defaultValue={v} className="h-7 w-24" onBlur={(e) => { const n = Number(e.target.value); if (Number.isFinite(n) && n !== v) save(c.key, { threshold: { ...c.threshold, [k]: n } }); }} /></label>
                    ))}</div> : <span className="text-xs text-slate-400">—</span>}</td>
                    <td className="py-3 text-right text-xs">{count ? <><b className="text-slate-900">{count.items}</b> anúncio(s)<br /><span className="text-slate-500">{count.accounts} conta(s)</span></> : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
