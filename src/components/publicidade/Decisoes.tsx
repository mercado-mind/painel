import { Bot } from "lucide-react";
import { Pill, Secao, TOM } from "./shared";

/* Decisões: onde cada proposta do agente aparece, lado a lado com o que o gestor fez. Vazia até o agente ligar. */

const COLUNAS: [string, string][] = [
  ["Conta", "Qual cliente."],
  ["Anúncio ou campanha", "MLB e título, ou o nome da campanha."],
  ["Frente", "Reestruturação, otimização semanal, acompanhamento diário ou relatório."],
  ["Ação proposta", "O que o agente sugere (mover, subir ROAS objetivo, pedir correção, manter…)."],
  ["Regra usada", "O item da configuração que embasou a decisão (ex.: matriz de causa-raiz, P-R16)."],
  ["Evidência", "Os números que o agente viu em cada janela: 30 dias, 15 dias, 7 dias e ontem."],
  ["Confiança", "Seguro, Provável ou Suposição."],
  ["O que o gestor fez", "Detectado no dia seguinte, pela diferença entre as coletas."],
  ["Seu veredito", "Agente certo, gestor certo, os dois ou nenhum, com o motivo. É o que vira padrão."],
  ["Resultado em 7 dias", "As 5 métricas juntas depois da decisão."],
];

export function Decisoes() {
  return <div className="space-y-4">
    <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center">
      <div className="rounded-full bg-blue-50 p-3 text-blue-700"><Bot className="h-6 w-6" /></div>
      <p className="text-base font-bold text-slate-900">O agente ainda não está decidindo</p>
      <p className="max-w-2xl text-sm text-slate-600">Hoje só a coleta roda. Quando o agente ligar, cada decisão entra aqui no dia em que foi tomada, com a evidência e, no dia seguinte, o que o gestor fez na conta. Você marca o veredito e isso alimenta os padrões.</p>
      <div className="mt-1 flex flex-wrap justify-center gap-1.5"><Pill className={TOM.ok}>Coleta: rodando</Pill><Pill className={TOM.mute}>Classificação: a construir</Pill><Pill className={TOM.mute}>Agente: a construir</Pill></div>
    </div>
    <Secao titulo="Como cada decisão vai aparecer" sub="Uma linha por decisão, com filtros por conta, frente, confiança e veredito.">
      <div className="grid gap-2 [grid-template-columns:repeat(auto-fill,minmax(240px,1fr))]">{COLUNAS.map(([t, d]) => <div key={t} className="rounded-lg border border-slate-200 bg-slate-50/60 p-3"><p className="text-xs font-bold text-slate-900">{t}</p><p className="mt-0.5 text-xs text-slate-600">{d}</p></div>)}</div>
    </Secao>
  </div>;
}
