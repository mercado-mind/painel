import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { apiRequest } from "@/lib/api";
import { cn } from "@/lib/utils";

type Msg = { de: "lead" | "henrique" | "template" | "ia"; texto: string; at: string };
type Dec = { at: string; leadId: string; nome: string; acao: "respondeu" | "silencio" | "erro"; motivo: string; lead: string; ia?: string; intencao?: string; ligacao?: string | null; bloqueada?: boolean; filtro?: string[]; tokens?: number; historico: Msg[]; contexto?: string };
const hora = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
const PAPEL: Record<Msg["de"], { nome: string; cls: string }> = {
  lead: { nome: "Lead", cls: "bg-blue-100 text-blue-800" }, ia: { nome: "IA", cls: "bg-violet-100 text-violet-800" },
  henrique: { nome: "Henrique / humano", cls: "bg-emerald-100 text-emerald-800" }, template: { nome: "Template / fluxo", cls: "bg-amber-100 text-amber-800" },
};
const ACAO = { respondeu: { t: "Respondeu", cls: "bg-emerald-100 text-emerald-800" }, silencio: { t: "Ficou quieta", cls: "bg-slate-200 text-slate-700" }, erro: { t: "Erro", cls: "bg-red-100 text-red-800" } } as const;

export function IaConversas() {
  const q = useQuery<{ decisoes: Dec[] }>({ queryKey: ["sdr-ia-decisoes"], queryFn: () => apiRequest("/api/comercial/sdr/ia/decisoes", { noCache: true }) as Promise<{ decisoes: Dec[] }>, retry: false, refetchOnWindowFocus: false, refetchInterval: 8_000 });
  const [filtro, setFiltro] = useState<"todas" | Dec["acao"]>("todas");
  const [aberta, setAberta] = useState<string | null>(null);
  if (q.isLoading) return <div className="flex min-h-[160px] items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-blue-600" /></div>;
  if (!q.data) return <p className="text-sm text-amber-800">Não foi possível carregar as conversas (só administrador vê).</p>;
  const lista = q.data.decisoes.filter((d) => filtro === "todas" || d.acao === filtro);
  return <div className="space-y-3">
    <p className="text-xs text-slate-600">Cada vez que a IA olhou uma mensagem de lead: se respondeu ou ficou quieta, o motivo, a conversa inteira (quem disse o quê) e o contexto do lead que ela leu. Atualiza sozinho.</p>
    <div className="flex flex-wrap gap-1">{(["todas", "respondeu", "silencio", "erro"] as const).map((f) => <button key={f} type="button" onClick={() => setFiltro(f)} className={cn("rounded-full border px-3 py-1 text-xs", filtro === f ? "border-blue-600 bg-blue-600 text-white" : "border-slate-200 text-slate-600 hover:bg-slate-50")}>{f === "todas" ? "Todas" : ACAO[f].t}</button>)}</div>
    {!lista.length && <p className="rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-500">Nada por aqui ainda. Com a IA ativa, cada mensagem de lead que ela analisar aparece aqui.</p>}
    <ul className="space-y-2">{lista.map((d) => { const id = `${d.leadId}-${d.at}`, open = aberta === id; return <li key={id} className="rounded-lg border border-slate-200 bg-white">
      <button type="button" onClick={() => setAberta(open ? null : id)} className="flex w-full flex-wrap items-center gap-2 px-3 py-2 text-left text-sm">
        <span className={cn("rounded-full px-2 py-0.5 text-xs font-bold", ACAO[d.acao].cls)}>{ACAO[d.acao].t}</span>
        <b className="text-slate-900">{d.nome}</b><span className="text-xs text-slate-500">{hora(d.at)}</span>
        <span className="min-w-0 flex-1 truncate text-xs text-slate-600">{d.motivo}</span>
      </button>
      {open && <div className="space-y-3 border-t border-slate-100 p-3 text-xs">
        <div><div className="mb-1 font-bold text-slate-900">Conversa até este ponto</div>
          <ul className="space-y-1">{d.historico.map((m, i) => <li key={i} className="flex gap-2"><span className={cn("h-fit shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold", PAPEL[m.de].cls)}>{PAPEL[m.de].nome}</span><span className="text-slate-800">{m.texto}</span></li>)}</ul></div>
        {d.ia && <div><div className="mb-1 font-bold text-slate-900">O que a IA mandou</div><p className="rounded bg-violet-50 p-2 text-slate-800">{d.ia}</p>
          <p className="mt-1 text-slate-500">{d.intencao ? `Intenção: ${d.intencao} · ` : ""}{d.ligacao ? `Ligação marcada: ${d.ligacao} · ` : ""}{d.tokens ? `${d.tokens} tokens · ` : ""}{d.bloqueada ? `Filtro barrou: ${(d.filtro || []).join("; ")}` : "Passou no filtro"}</p></div>}
        {d.contexto && <div><div className="mb-1 font-bold text-slate-900">Contexto do lead que ela leu</div><pre className="whitespace-pre-wrap rounded bg-slate-50 p-2 font-sans text-slate-700">{d.contexto}</pre></div>}
      </div>}
    </li>; })}</ul>
  </div>;
}
