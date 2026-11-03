import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { apiGet, apiPut } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

interface Member { id: string; name: string; email: string | null }
interface Resp { team: Member[]; members: Member[] }

/** Configurações › Meta: quem entra na meta de atraso do operacional (membros do ClickUp). */
export function OperationalTeamCard() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const query = useQuery<Resp>({ queryKey: ["goals", "team"], queryFn: () => apiGet("/api/goals/settings/team") as Promise<Resp> });
  const [team, setTeam] = useState<Member[] | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (query.data && team === null) setTeam(query.data.team); }, [query.data, team]);

  if (query.isLoading || !team) return <Card className="border-slate-200"><CardContent className="flex justify-center p-6"><Loader2 className="h-5 w-5 animate-spin text-blue-600" /></CardContent></Card>;
  if (query.isError) return <Card className="border-amber-200 bg-amber-50"><CardContent className="p-4 text-sm text-amber-800">{(query.error as Error)?.message || "Erro ao carregar o time."}</CardContent></Card>;

  const members = [...(query.data?.members || [])];
  for (const m of team) if (!members.some((x) => x.id === m.id)) members.push(m);
  const selected = new Set(team.map((m) => m.id));
  const toggle = (m: Member) => setTeam(selected.has(m.id) ? team.filter((x) => x.id !== m.id) : [...team, m]);
  const setEmail = (id: string, email: string) => setTeam(team.map((m) => (m.id === id ? { ...m, email } : m)));
  const save = async () => {
    try {
      setSaving(true);
      await apiPut("/api/goals/settings/team", { team });
      toast({ title: "Time salvo" });
      await queryClient.invalidateQueries({ queryKey: ["goals"] });
    } catch (error: unknown) {
      toast({ title: "Não foi possível salvar", description: error instanceof Error ? error.message : "", variant: "destructive" });
    } finally { setSaving(false); }
  };

  return (
    <Card className="min-w-0 border-slate-200 shadow-sm">
      <CardHeader>
        <CardTitle className="text-base">Time operacional (meta de atraso)</CardTitle>
        <p className="text-xs text-slate-500">Marque quem entra na meta. O grupo soma todas as tarefas com algum deles como responsável. O e-mail liga a pessoa ao login do painel: é assim que cada um vê a própria linha.</p>
      </CardHeader>
      <CardContent className="space-y-2">
        {members.length === 0 && <p className="text-sm text-slate-500">Nenhum responsável encontrado nas tarefas dos últimos 90 dias.</p>}
        <ul className="divide-y divide-slate-100">
          {members.map((m) => {
            const on = selected.has(m.id);
            const mine = team.find((x) => x.id === m.id);
            return (
              <li key={m.id} className="flex flex-wrap items-center gap-3 py-2">
                <label className="flex min-w-[200px] items-center gap-2 text-sm">
                  <input type="checkbox" className="h-4 w-4" checked={on} onChange={() => toggle(m)} />
                  <span className="font-medium text-slate-800">{m.name}</span>
                </label>
                {on && <Input aria-label={`E-mail do login de ${m.name}`} className="h-8 max-w-xs text-sm" placeholder="e-mail do login no painel" value={mine?.email || ""} onChange={(e) => setEmail(m.id, e.target.value)} />}
              </li>
            );
          })}
        </ul>
        <Button type="button" variant="outline" disabled={saving} onClick={save}>{saving && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Salvar time</Button>
      </CardContent>
    </Card>
  );
}
