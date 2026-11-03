import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Loader2 } from "lucide-react";
import { apiGet, apiPost } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

interface Item {
  id: number; taskId: string; taskName: string; listName: string | null; taskStatus: string | null; url: string | null;
  assignees: string[]; currentDue: string | null; done: boolean;
  previousDue: string | null; newDue: string | null; changedAt: string; changedBy: string | null;
  status: "pendente" | "contabilizar" | "nao_contabilizar"; officialDue: string | null; decidedBy: string | null; decidedAt: string | null;
}
interface Resp { status: "pendentes" | "decididas"; items: Item[] }

const date = (d: string | null) => (d ? d.split("-").reverse().join("/") : "sem data");
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—");

function Row({ item, decided }: { item: Item; decided: boolean }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [asking, setAsking] = useState(false);
  const [day, setDay] = useState(item.newDue || "");
  const [saving, setSaving] = useState(false);
  const decide = async (decision: "contabilizar" | "nao_contabilizar") => {
    try {
      setSaving(true);
      await apiPost(`/api/goals/due-changes/${item.id}/decision`, decision === "nao_contabilizar" ? { decision, officialDue: day } : { decision });
      toast({ title: decision === "contabilizar" ? "Contabilizado: conta como atraso" : `Não contabilizado: novo prazo ${date(day)}` });
      setAsking(false);
      await queryClient.invalidateQueries({ queryKey: ["goals"] });
    } catch (error: unknown) {
      toast({ title: "Não foi possível salvar", description: error instanceof Error ? error.message : "", variant: "destructive" });
    } finally { setSaving(false); }
  };
  return (
    <li className="space-y-2 py-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="flex items-center gap-1 font-medium text-slate-900">
            <span className="break-words">{item.taskName}</span>
            {item.url && <a href={item.url} target="_blank" rel="noreferrer" aria-label="Abrir no ClickUp" className="text-slate-400 hover:text-blue-600"><ExternalLink className="h-3.5 w-3.5" /></a>}
          </p>
          <p className="text-xs text-slate-500">{[item.listName, item.assignees.join(", ") || "sem responsável", item.taskStatus].filter(Boolean).join(" · ")}</p>
        </div>
        {decided && (
          <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold", item.status === "contabilizar" ? "bg-red-100 text-red-700" : "bg-emerald-100 text-emerald-700")}>
            {item.status === "contabilizar" ? "Contabilizado" : `Não contabilizado · prazo ${date(item.officialDue)}`}
          </span>
        )}
      </div>
      <p className="text-sm text-slate-700">
        Venceu em <b>{date(item.previousDue)}</b> e foi adiada para <b>{date(item.newDue)}</b>
        <span className="text-slate-500"> · por {item.changedBy || "—"} em {when(item.changedAt)}</span>
        {item.done && <span className="ml-1 rounded bg-slate-100 px-1.5 text-[11px] text-slate-600">já concluída</span>}
      </p>
      {decided ? (
        <p className="text-xs text-slate-400">Decidido por {item.decidedBy || "—"} em {when(item.decidedAt)}</p>
      ) : asking ? (
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-xs text-slate-600">Nova data oficial<Input type="date" className="mt-0.5 h-9 w-44" value={day} onChange={(e) => setDay(e.target.value)} /></label>
          <Button type="button" size="sm" disabled={saving || !day} onClick={() => decide("nao_contabilizar")}>{saving && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Confirmar</Button>
          <Button type="button" size="sm" variant="ghost" disabled={saving} onClick={() => setAsking(false)}>Cancelar</Button>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="destructive" disabled={saving} onClick={() => decide("contabilizar")}>Contabilizar</Button>
          <Button type="button" size="sm" variant="outline" disabled={saving} onClick={() => setAsking(true)}>Não contabilizar</Button>
        </div>
      )}
    </li>
  );
}

/**
 * Gestão operacional › Aprovar Tarefas (só admin): adiamentos feitos depois que o vencimento já tinha passado.
 * Contabilizar = conta como atraso (vale a data anterior). Não contabilizar = nova data oficial; a tarefa volta a ficar em aberto até ela.
 */
export function DueDateApprovalsView() {
  const [tab, setTab] = useState<"pendentes" | "decididas">("pendentes");
  const query = useQuery<Resp>({ queryKey: ["goals", "due-changes", tab], queryFn: () => apiGet("/api/goals/due-changes", { status: tab }) as Promise<Resp> });
  const items = query.data?.items || [];
  return (
    <div className="space-y-4">
      <div role="tablist" aria-label="Aprovar Tarefas" className="inline-flex rounded-md border border-slate-200 bg-white p-0.5">
        {([["pendentes", "Pendentes"], ["decididas", "Decididas"]] as const).map(([v, t]) => (
          <button key={v} type="button" role="tab" aria-selected={tab === v} onClick={() => setTab(v)} className={cn("h-8 rounded px-3 text-sm", tab === v ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100")}>{t}</button>
        ))}
      </div>
      <Card className="min-w-0 border-slate-200 shadow-sm">
        <CardHeader>
          <CardTitle className="text-base">{tab === "pendentes" ? "Vencimentos adiados depois de vencer" : "Decisões tomadas"}</CardTitle>
          <p className="text-xs text-slate-500">
            <b>Contabilizar</b>: conta como atraso na meta (vale a data que venceu). <b>Não contabilizar</b>: caso específico; você define a nova data oficial e a tarefa volta a ficar em aberto até ela. Se adiarem de novo depois de vencer, ela volta para esta lista. Enquanto estiver pendente, vale a data que venceu.
          </p>
        </CardHeader>
        <CardContent>
          {query.isLoading && <div className="flex justify-center p-6"><Loader2 className="h-6 w-6 animate-spin text-blue-600" /></div>}
          {query.isError && <p className="text-sm text-amber-800">{(query.error as Error)?.message || "Erro ao carregar."}</p>}
          {query.data && (items.length === 0
            ? <p className="py-6 text-center text-sm text-slate-400">{tab === "pendentes" ? "Nenhum adiamento esperando decisão." : "Nenhuma decisão ainda."}</p>
            : <ul className="divide-y divide-slate-100">{items.map((i) => <Row key={i.id} item={i} decided={tab === "decididas"} />)}</ul>)}
        </CardContent>
      </Card>
    </div>
  );
}
