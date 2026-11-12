import { useEffect, useState } from "react";
import { Bot, Loader2 } from "lucide-react";
import { apiGet, apiPatch } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";
import { useRobotOwner } from "@/hooks/useRobotDailyTasks";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

type Check = { key: string; label: string; description: string; enabled: boolean };
type Data = { robotActive: boolean; masterOn: boolean; checks: Check[] };

/** Configurações › Robô (só Publicidade): liga/desliga o robô da conta e escolhe o que ele consulta. */
export function RobotAccountSettings() {
  const { toast } = useToast();
  const { ownerParam } = useRobotOwner();
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);
  const qs = ownerParam ? `?ownerId=${encodeURIComponent(ownerParam.ownerId)}` : "";

  useEffect(() => {
    setFailed(false);
    apiGet(`/api/ml/robot/account-settings${qs}`).then(setData).catch(() => setFailed(true));
  }, [qs]);

  const save = async (id: string, body: Record<string, unknown>, msg: string) => {
    setSaving(id);
    try { setData(await apiPatch(`/api/ml/robot/account-settings${qs}`, body)); toast({ title: msg }); }
    catch (err) { toast({ title: "Não foi possível salvar", description: err instanceof Error ? err.message : undefined, variant: "destructive" }); }
    finally { setSaving(null); }
  };

  if (failed) return <div className="rounded-xl bg-white p-6 text-sm text-slate-600 shadow-sm">Não foi possível carregar a configuração do robô. Atualize a página em instantes.</div>;
  if (!data) return <div className="flex h-40 items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-blue-500" /></div>;
  const offByUs = !data.masterOn;

  return (
    <div className="space-y-6">
      <Card className="border-none shadow-md">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg"><Bot className="h-5 w-5 text-blue-600" /> Robô da sua conta</CardTitle>
          <CardDescription>Toda madrugada o robô analisa os seus anúncios e monta as tarefas do dia, que aparecem em Alertas e no card “Tarefas diárias” da Visão Geral.</CardDescription>
        </CardHeader>
        <CardContent>
          <label className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
            <span>
              <span className="block font-semibold text-slate-900">Robô ativo</span>
              <span className="block text-xs text-slate-500">{offByUs ? "O robô está pausado pela Mercado Mind para todas as contas." : data.robotActive ? "Ligado: as tarefas são atualizadas toda madrugada." : "Desligado: não entram tarefas novas."}</span>
            </span>
            <Switch checked={data.robotActive} disabled={saving === "master"} onCheckedChange={(v) => save("master", { robotActive: v }, v ? "Robô ligado" : "Robô desligado")} aria-label="Robô ativo" />
          </label>
        </CardContent>
      </Card>

      <Card className={cn("border-none shadow-md", !data.robotActive && "opacity-60")}>
        <CardHeader>
          <CardTitle className="text-lg">O que o robô consulta</CardTitle>
          <CardDescription>Escolha quais análises entram nas suas tarefas diárias.</CardDescription>
        </CardHeader>
        <CardContent className="divide-y divide-slate-100">
          {data.checks.map((c) => (
            <label key={c.key} className="flex items-center justify-between gap-4 py-3">
              <span className="min-w-0">
                <span className="block font-semibold text-slate-900">{c.label}</span>
                <span className="block text-xs text-slate-500">{c.description}</span>
              </span>
              <Switch checked={c.enabled} disabled={!data.robotActive || saving === c.key}
                onCheckedChange={(v) => save(c.key, { key: c.key, enabled: v }, `${c.label}: ${v ? "ligada" : "desligada"}`)} aria-label={c.label} />
            </label>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
