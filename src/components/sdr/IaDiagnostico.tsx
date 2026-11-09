import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiPost, apiRequest } from "@/lib/api";

type Rev = { resumo: string; acertos: string[]; problemas: { lead: string; o_que_houve: string; sugestao: string }[]; melhorias_prompt: string[] };
type Diag = { at: string; numeros: { conversas: number; respostas: number; silencios: number; erros: number; ligacoes: number; filtroBarrou: number; porRegra: number; tokens: number; silenciosPorMotivo: Record<string, number>; intencoes: Record<string, number> }; revisao: Rev | null; erroRevisao?: string };
const dh = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });

export function IaDiagnostico() {
  const qc = useQueryClient();
  const q = useQuery<{ diagnosticos: Diag[] }>({ queryKey: ["sdr-ia-diags"], queryFn: () => apiRequest("/api/comercial/sdr/ia/diagnosticos", { noCache: true }) as Promise<{ diagnosticos: Diag[] }>, retry: false, refetchOnWindowFocus: false });
  const [busy, setBusy] = useState(false);
  async function gerar() {
    setBusy(true);
    try { await apiPost("/api/comercial/sdr/ia/diagnostico", {}); toast.success("Diagnóstico gerado."); await qc.invalidateQueries({ queryKey: ["sdr-ia-diags"] }); }
    catch (e: any) { toast.error(e?.message || "Não foi possível gerar."); } finally { setBusy(false); }
  }
  if (q.isLoading) return <div className="flex min-h-[160px] items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-blue-600" /></div>;
  const lista = q.data?.diagnosticos || [];
  return <div className="space-y-4">
    <div className="flex flex-wrap items-center gap-3">
      <p className="text-xs text-slate-600">Todo dia às 07:40 a IA revisa as conversas das últimas 24 h e aponta erros e melhorias de prompt. Ela só sugere: nada muda sozinho.</p>
      <Button size="sm" className="ml-auto" disabled={busy} onClick={gerar}>{busy ? "Gerando…" : "Gerar agora (últimas 24 h)"}</Button>
    </div>
    {!lista.length && <p className="rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-500">Nenhum diagnóstico ainda. O primeiro sai amanhã às 07:40, ou clique em “Gerar agora”.</p>}
    {lista.map((d, i) => <div key={d.at} className="space-y-2 rounded-lg border border-slate-200 bg-white p-3 text-sm">
      <div className="flex flex-wrap items-center gap-3"><b className="text-slate-900">{dh(d.at)}</b>{i === 0 && <span className="rounded-full bg-blue-100 px-2 py-0.5 text-xs font-bold text-blue-800">mais recente</span>}</div>
      <div className="grid grid-cols-2 gap-2 text-center sm:grid-cols-6">{([["Conversas", d.numeros.conversas], ["Respostas", d.numeros.respostas], ["Ligações marcadas", d.numeros.ligacoes], ["Ficou quieta", d.numeros.silencios], ["Filtro barrou", d.numeros.filtroBarrou], ["Erros", d.numeros.erros]] as const).map(([k, v]) => <div key={k} className="rounded bg-slate-50 p-2"><div className="text-lg font-extrabold text-slate-900">{v}</div><div className="text-[11px] text-slate-500">{k}</div></div>)}</div>
      {d.revisao ? <>
        <p className="text-slate-800">{d.revisao.resumo}</p>
        {d.revisao.acertos.length > 0 && <div><div className="text-xs font-bold text-emerald-700">O que funcionou</div><ul className="list-disc pl-4 text-xs text-slate-700">{d.revisao.acertos.map((a, j) => <li key={j}>{a}</li>)}</ul></div>}
        {d.revisao.problemas.length > 0 && <div><div className="text-xs font-bold text-red-700">Problemas</div><ul className="space-y-1 text-xs text-slate-700">{d.revisao.problemas.map((p, j) => <li key={j} className="rounded bg-red-50 p-2"><b>{p.lead}:</b> {p.o_que_houve}<div className="text-slate-600">Sugestão: {p.sugestao}</div></li>)}</ul></div>}
        {d.revisao.melhorias_prompt.length > 0 && <div><div className="text-xs font-bold text-violet-700">Melhorias sugeridas no prompt</div><ul className="list-disc pl-4 text-xs text-slate-700">{d.revisao.melhorias_prompt.map((a, j) => <li key={j}>{a}</li>)}</ul></div>}
      </> : <p className="text-xs text-amber-800">{d.erroRevisao || "Sem revisão neste dia."}</p>}
    </div>)}
  </div>;
}
