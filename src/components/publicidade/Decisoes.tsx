import { Bot, Check, User, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Pill, Secao, TOM } from "./shared";

/*
 * Decisões: o que o agente propôs e o que o gestor fez, nos dois sentidos, por conta.
 * Vazia até o agente ligar. Abaixo, o modelo de como cada conta vai aparecer (exemplo com dados reais de 03/12).
 */

type Grupo = "igual" | "so_agente" | "so_gestor" | "diverge";
const GRUPOS: Record<Grupo, [string, string, string]> = {
  igual: ["Os dois fizeram", TOM.ok, "Agente e gestor tomaram a mesma decisão."],
  diverge: ["Decisões diferentes", TOM.warn, "Os dois mexeram no mesmo anúncio ou campanha, de jeitos diferentes."],
  so_agente: ["Só o agente", TOM.info, "O agente faria e o gestor não fez."],
  so_gestor: ["Só o gestor", "border-violet-200 bg-violet-50 text-violet-700", "O gestor fez e o agente não propôs."],
};

const EXEMPLO: { grupo: Grupo; alvo: string; agente: string; gestor: string; porque: string }[] = [
  { grupo: "igual", alvo: "Campanha InterFolha (Promed)", agente: "Pausar", gestor: "Pausou", porque: "ROAS 0,7 em 7 dias (R$ 203 → R$ 138)." },
  { grupo: "diverge", alvo: "Kit 12 Fuchs ATF 6400 (GSA)", agente: "Revisar o anúncio antes de mexer na campanha", gestor: "Moveu para a Incubadora", porque: "56 cliques e nenhuma venda em 30 dias; acima da folga de 50." },
  { grupo: "so_agente", alvo: "Óleo Agrícola Deiton 10w30 (GSA)", agente: "Levar para Rentabilidade", gestor: "—", porque: "ROAS 33 em 7 dias e em 30 dias." },
  { grupo: "so_gestor", alvo: "Curva C – Visibilidade (M&M Decor)", agente: "—", gestor: "Pausou e criou outra visibilidade", porque: "ROAS 7,5 em 30 dias; a nova está em 3,5." },
];

export function Decisoes() {
  return <div className="space-y-4">
    <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-slate-300 bg-white px-6 py-8 text-center">
      <div className="rounded-full bg-blue-50 p-3 text-blue-700"><Bot className="h-6 w-6" /></div>
      <p className="text-base font-bold text-slate-900">O agente ainda não está decidindo</p>
      <p className="max-w-2xl text-sm text-slate-600">Hoje rodam a coleta e a foto diária. Quando o agente ligar, cada conta aparece aqui como no modelo abaixo: o que os dois fizeram igual, o que fizeram diferente, o que só o agente faria e o que só o gestor fez. O que o gestor fez vem da mensagem dele no ClickUp, conferida pela foto diária.</p>
      <div className="mt-1 flex flex-wrap justify-center gap-1.5"><Pill className={TOM.ok}>Coleta: rodando</Pill><Pill className={TOM.ok}>Foto diária: rodando</Pill><Pill className={TOM.info}>Classificação: em homologação</Pill><Pill className={TOM.mute}>Agente: a construir</Pill></div>
    </div>

    <Secao titulo="Modelo: como cada conta vai aparecer" sub="Exemplo com números reais da coleta de 03/12. As decisões do agente aqui foram simuladas à mão."
      ajuda="Uma lista por conta, em quatro grupos. Para cada linha: o anúncio ou campanha, o que o agente faria, o que o gestor fez e o número que embasou. Clicando numa linha abrem as janelas 30/15/7 dias e ontem, a regra usada e a confiança. Sete dias depois, entra o resultado.">
      <div className="mb-3 flex flex-wrap gap-1.5">{(Object.keys(GRUPOS) as Grupo[]).map((g) => <Pill key={g} className={GRUPOS[g][1]} title={GRUPOS[g][2]}>{GRUPOS[g][0]}</Pill>)}</div>
      <div className="overflow-hidden rounded-lg border border-slate-200">
        <div className="hidden grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.4fr)] gap-3 bg-slate-50 px-4 py-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500 md:grid">
          <span>Anúncio ou campanha</span><span className="flex items-center gap-1"><Bot className="h-3.5 w-3.5" />Agente</span><span className="flex items-center gap-1"><User className="h-3.5 w-3.5" />Gestor</span><span>Por quê (dados)</span>
        </div>
        <ul className="divide-y divide-slate-100">{EXEMPLO.map((e) => <li key={e.alvo} className="grid gap-1.5 px-4 py-3 text-sm md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.4fr)] md:items-center md:gap-3">
          <div className="min-w-0"><Pill className={GRUPOS[e.grupo][1]}>{GRUPOS[e.grupo][0]}</Pill><p className="mt-1 truncate font-semibold text-slate-900">{e.alvo}</p></div>
          <p className={cn("text-slate-800", e.agente === "—" && "text-slate-400")}>{e.agente}</p>
          <p className={cn("text-slate-800", e.gestor === "—" && "text-slate-400")}>{e.gestor}</p>
          <p className="text-xs text-slate-600">{e.porque}</p>
        </li>)}</ul>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-slate-500">
        <span>Seu veredito em cada linha:</span>
        <span className="inline-flex items-center gap-1"><Check className="h-3.5 w-3.5 text-emerald-600" />agente certo</span>
        <span className="inline-flex items-center gap-1"><Check className="h-3.5 w-3.5 text-violet-600" />gestor certo</span>
        <span className="inline-flex items-center gap-1"><X className="h-3.5 w-3.5 text-rose-600" />nenhum dos dois</span>
        <span>· vira padrão só com a sua aprovação</span>
      </div>
    </Secao>
  </div>;
}
