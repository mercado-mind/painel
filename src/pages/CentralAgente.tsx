import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api";
import { cn } from "@/lib/utils";
import { Agente } from "@/components/publicidade/Agente";
import { Aprendizado } from "@/components/publicidade/Aprendizado";
import { Contas } from "@/components/publicidade/Contas";
import { Decisoes } from "@/components/publicidade/Decisoes";
import { Execucoes } from "@/components/publicidade/Execucoes";
import { Fontes } from "@/components/publicidade/Fontes";
import { VisaoGeral } from "@/components/publicidade/VisaoGeral";
import { Erro, Loading, quando, type AgenteCfg, type Coleta } from "@/components/publicidade/shared";

/* Publicidade (somente admin): um item no menu, seis abas. Mesmo molde da Operação SDR. */

const ABAS: [string, string][] = [["visao", "Visão geral"], ["contas", "Contas"], ["decisoes", "Decisões"], ["aprendizado", "Aprendizado"], ["fontes", "Fontes do cliente"], ["agentes", "Agentes"], ["agente", "Configuração"]];

export default function Publicidade() {
  const [params, setParams] = useSearchParams();
  const aba = ABAS.some(([k]) => k === params.get("aba")) ? params.get("aba")! : "visao";
  const conta = params.get("conta");
  const ir = (k: string, extra: Record<string, string> = {}) => setParams({ aba: k, ...extra }, { replace: true });

  const coleta = useQuery<Coleta>({ queryKey: ["publicidade", "coleta"], queryFn: () => apiRequest("/api/agente-mm/coleta", { noCache: true }) as Promise<Coleta>, retry: false, refetchOnWindowFocus: false, staleTime: 60_000 });
  const agente = useQuery<AgenteCfg>({ queryKey: ["publicidade", "agente"], queryFn: () => apiRequest("/api/agente-mm/agente", { noCache: true }) as Promise<AgenteCfg>, retry: false, refetchOnWindowFocus: false, staleTime: 60_000 });
  const exec = useQuery<{ ligado: boolean; execucoes: { iniciado_em: string }[] }>({ queryKey: ["publicidade", "execucoes"], queryFn: () => apiRequest("/api/agente-mm/execucoes", { noCache: true }) as any, retry: false, refetchOnWindowFocus: false, staleTime: 60_000 });
  const ultima = coleta.data?.rodadas[0]?.inicio || coleta.data?.resumo.ultimaColeta;
  const ultimaDecisao = exec.data?.execucoes?.[0]?.iniciado_em;

  return <div className="mx-auto w-full max-w-[1480px] space-y-5 p-4 md:p-6">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h1 className="text-lg font-bold text-slate-900">Publicidade · Agente de Mercado Ads</h1>
        <p className="text-sm text-slate-500">Coleta diária das contas, análise por janela, decisões do agente e a configuração de como ele pensa.</p></div>
      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
        <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700" title="O painel lê o Mercado Ads de cada conta uma vez por dia, às 10h40."><span className="h-2 w-2 rounded-full bg-emerald-600" />{ultima ? `Coleta de ${quando(ultima)}` : "Coleta diária"} · todo dia, 10h40</span>
        <span className={cn("inline-flex items-center gap-1.5 font-semibold", ultimaDecisao ? "text-blue-700" : "text-slate-500")} title="Fase 1 (treinamento): o agente decide e registra, mas não executa nada. As decisões aparecem na aba Decisões."><span className={cn("h-2 w-2 rounded-full", ultimaDecisao ? "bg-blue-600" : "bg-slate-300")} />Agente: em simulação{ultimaDecisao ? ` · última ${quando(ultimaDecisao)}` : exec.data?.ligado ? " · roda após a coleta" : ""}</span>
      </div>
    </div>

    <nav className="flex gap-1 overflow-x-auto border-b border-slate-200" role="tablist" aria-label="Publicidade">
      {ABAS.map(([k, t]) => <button key={k} type="button" role="tab" aria-selected={aba === k} onClick={() => ir(k)}
        className={cn("whitespace-nowrap border-b-2 px-3.5 py-2 text-sm font-bold", aba === k ? "border-blue-700 text-slate-900" : "border-transparent text-slate-500 hover:text-slate-700")}>{t}</button>)}
    </nav>

    {aba === "agente" ? (agente.isLoading ? <Loading /> : agente.error || !agente.data ? <Erro error={agente.error} /> : <Agente cfg={agente.data} />)
      : aba === "decisoes" ? <Decisoes />
      : aba === "aprendizado" ? <Aprendizado />
      : aba === "fontes" ? <Fontes />
      : aba === "agentes" ? <Execucoes />
      : coleta.isLoading ? <Loading /> : coleta.error || !coleta.data ? <Erro error={coleta.error} />
      : aba === "contas" ? <Contas coleta={coleta.data} conta={conta} setConta={(id) => ir("contas", { conta: id })} regua={agente.data?.regua} />
      : <VisaoGeral coleta={coleta.data} abrirConta={(id) => ir("contas", { conta: id })} />}
  </div>;
}
