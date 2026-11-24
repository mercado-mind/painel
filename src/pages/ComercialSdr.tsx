import { BadgeLigacao } from "@/components/sdr/AgendaTab";
import { Ajuda } from "@/components/sdr/Ajuda";
import { useEspera } from "@/components/sdr/espera";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ExternalLink, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { apiPost, apiPut, apiRequest } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { FichaProvider, LeadFicha, useFicha } from "@/components/sdr/LeadFicha";
import { AgendaTab } from "@/components/sdr/AgendaTab";
import { FocoView , FocoErro } from "@/components/sdr/FocoTab";
import { MudancasTab } from "@/components/sdr/MudancasTab";
import { AvisoLigacao } from "@/components/sdr/AvisoLigacao";
import { CadenciaTab } from "@/components/sdr/CadenciaTab";
import { IaTab } from "@/components/sdr/IaTab";
import { EmContatoPainel } from "@/components/sdr/EmContato";
import { montarFluxo, relogioDesde } from "@/components/sdr/fluxo";

/* ---------- tipos da API (/api/comercial/sdr) ---------- */
type Config = Record<string, any> & { ordem: string[]; grupos: Record<string, boolean> };
type FilaItem = { crm: { status: "venda" | "reuniao" | "perdido"; stage: string; at: string | null } | null; leadId: string; businessId: string; name: string; revenue: string; group: string; ad: string | null; campaign: string | null; stage: string; fromStage: string | null; movedToday: boolean; createdAt: string; tags: string[]; reason: string; url: string; aprovar?: Aprov };
type Aprov = { from: string; to: string | null; tags: string[]; note: string; why: string; missing: string | null; businessId: string | null; done: string | null };
type Act = { id: string; leadId: string | null; leadName: string; title: string; description: string; startDate: string | null; done: boolean; completedAt: string | null };
export type Ctx = { checkedAt: string; lastAt: string | null; lastFrom: "lead" | "nos" | null; waitingSince: string | null; messages: number; audios: number; ctxAt?: string; ctxError?: string;
  waitingAudio?: boolean;
  ctx?: { cenario: string; situacao: string; sinais: { sinal: string; evidencia: string }[]; abordagem: string; mensagem?: string; temperatura: "fria" | "morna" | "quente"; trava?: { tipo: string; onde: string; trecho: string; fazer: string } } };
type Conv = { leadId: string; name: string; stage: string; group: string; createdAt: string; lastAt: string; lastFrom: "lead" | "nos"; waitingSince: string | null; inToday: number; outToday: number; total: number; responded: boolean; url: string; hasContext: boolean };
type LProp = { id: string; titulo: string; tipo: string; problema: string; acao: string; impacto: string; como_medir: string; evidencia: string; status: "pendente" | "aprovada" | "recusada"; decidedBy?: string; decidedAt?: string };
type Usage = { calls: number; input: number; output: number; cacheRead: number; cacheWrite: number; usd: number };
type Proposal = { cenario: string; etapa: string; tags: string[]; proxima_acao: string; proxima_data: string | null; lixo: boolean; confianca: string };
type Round = { id: string; at: string; by: string; scope: string; label: string; status: "pedido" | "andamento" | "pronta" | "erro" | "cancelada"; summary?: string; progress?: { step: string; pct: number; at: string }; pickedAt?: string; doneAt?: string; usage?: Usage; details?: { moves?: { leadId: string; name: string; from: string; to: string }[] } };
type Flow = { id: string; nome: string; gatilho: string; etapa: string; condicao: string; espera: number; mensagem: string; depois: string; status: string; at: string; by: string };
type Metrics = {
  funnel: Record<"hoje" | "7d" | "mes", { label: string; count: number; detail?: string }[]>;
  periods?: Record<"hoje" | "7d" | "mes", { from: string; to: string; days: number }>;
  speed: { medianShift: number | null; medianOff: number | null; base: number; underTarget: number | null; noContact: number };
  conversations: { withConversation: number; responded: number; awaitingLead3d: number; awaitingUs: { leadId: string; name: string; since: string; url: string }[]; awaitingUsTotal: number; byHour: { hour: number; inbound: number; outbound: number }[] };
  score: { calls: number; answered: number; meetings: number; yesterday: { calls: number; answered: number; meetings: number; lost: number }; wonMonth: number; wonMonthValue: number; meetingsMonth: number };
  costs: { spendMonth: number | null; leadsMonth: number; meetingsMonth: number; wonMonth: number; wonMonthValue: number; perLead: number | null; perMeeting: number | null; perSale: number | null; leadToMeeting: number | null; meetingToSale: number | null; olderWon: number; olderWonValue: number };
  losses: { reason: string; n: number }[];
  activity: { day: string; sent: number; leadsMessaged: number; newLeads: number; received: number; leadsReplied: number; leadIds: string[] }[];
  hours: { rows: { hour: number; sent: number; replied: number; leadMsgs: number; rate: number | null }[]; best: { hour: number; sent: number; replied: number; rate: number | null }[] };
  salesOrigin: { leadId: string; name: string; value: number; wonAt: string; leadAt: string; kind: "pago-mes" | "pago-anterior" | "organico"; campaign: string | null; ad: string | null; source: string | null; tags: string[]; days: number }[];
  salesByKind: Record<"pago-mes" | "pago-anterior" | "organico", { n: number; value: number }>;
};
export type SdrData = {
  config: Config; history: { at: string; by: string; change: string }[]; fila: FilaItem[]; filaFixedAt: string | null; filaFromRoutine: number | null; metrics: Metrics; flows: Flow[];
  activities: { day: string; at: string; ligar: Act[]; responder: Act[]; retirados?: Act[] } | null; metaUntil: string | null; context: Record<string, Ctx>;
  touch: { stage: string; entered: number; responded: number; toMeeting: number; responseRate: number | null }[];
  conversations: Conv[]; signals: { sinal: string; n: number; leads: string[] }[];
  stalls: { leadId: string; name: string; lastAt: string | null; tipo: string; onde: string; trecho: string; fazer: string; url: string }[];
  audio: { pending: number; ready: boolean };
  unlinked: { day: string; items: { convId: string; name: string; phone: string; lastAt: string }[] };
  rates: { contactToAnswer: number | null; answerToMeeting: number | null; meetingToSale: number | null; base: Record<string, number> };
  goal: { revenue: { realized: number | null; goal: number | null; superGoal: number | null; missingToGoal: number | null }; meetings: { actual: number; goal: number | null } | null; elapsed: number; day: string } | null;
  learning: { weeks: { week: string; at: string; resumo: string; proposals: LProp[] }[]; playbook: { at: string; texto: string; origem: string }[] };
  closer: { leadId: string; name: string; from: string | null; to: string; at: string; won: boolean; value: number | null; campaign: string | null; ad: string | null; createdAt: string | null; group: string }[];
  corrections: Record<string, { text: string; at: string; by: string; status: string; proposal?: Proposal; error?: string }>;
  aiUsage: { months: Record<string, Usage>; days: Record<string, Usage>; aiReady?: boolean; checkedAt?: string };
  results: Record<string, { result: string; reason: string | null; at: string }>;
  rounds: Round[]; updatedAt?: string | null; isAdmin?: boolean; crmWrites?: CrmWrite[]; chegando?: Chegou[]; chegandoAt?: string | null;
};

const TABS: [string, string][] = [["fila", "Primeiro contato"], ["contato", "Em contato"], ["mudancas", "Mudanças"], ["agenda", "Agenda de ligações"], ["cadencia", "Cadência"], ["ia", "IA (inativa)"], ["automacoes", "Automações"], ["custos", "Custos"], ["conversas", "Conversas"], ["rodadas", "Rodadas"], ["config", "Configurações"]];
const ST: Record<string, [string, string]> = {
  aligar: ["A ligar", "bg-slate-100 text-slate-600 border border-slate-200"], naoatendeu: ["Não atendeu", "bg-amber-50 text-amber-800"],
  atendeu: ["Atendeu", "bg-indigo-50 text-indigo-700"], reuniao: ["Reunião agendada", "bg-emerald-100 text-emerald-800"], venda: ["Venda", "bg-emerald-600 text-white"], perdido: ["Perdido", "bg-red-50 text-red-700"],
};
const RST: Record<string, [string, string]> = { pedido: ["Na fila do servidor", "bg-slate-100 text-slate-600"], andamento: ["Em andamento", "bg-amber-50 text-amber-800"], pronta: ["Pronta", "bg-emerald-100 text-emerald-800"], erro: ["Deu erro", "bg-red-50 text-red-700"], cancelada: ["Cancelada", "border border-slate-200 bg-white text-slate-500"] };
const SCOPES: [string, string, string][] = [
  ["geral", "Rodada completa", "Aplica correções do Henrique, atualiza cards, refaz a fila e as métricas"],
  ["correcoes", "Só as correções do Henrique", "Lê os campos livres e reescreve o cenário nos cards"],
  ["cards", "Só cards (etapas e tags)", "Avança D(n)→D(n+1), aplica tags, conclui atividades"],
  ["fila", "Só a fila do dia", "Reordena a fila e puxa leads novos que chegaram"],
  ["metricas", "Só métricas e custos", "Recalcula KPIs, sem mexer em card"],
];
const ROUND_TARGETS: [string, string][] = [["fila", "Os leads da fila de hoje"], ["esperando", "Quem espera nosso retorno"], ["grupo-a", "Todo o Grupo A"], ["100k", "Todos os 100k+"], ["grupo-b", "Todo o Grupo B"], ["base", "Toda a base aberta"]];
const LOSS = ["Lixo / não é lead", "Sem caixa", "Fora do perfil", "Sumiu", "Decisor ausente", "Escolheu concorrente"];
/** Marca na hora, na tela, que o lead foi aprovado (o CRM confirma em seguida); se der erro, a tela volta ao que o servidor diz. */
function marcarAprovado(qc: ReturnType<typeof useQueryClient>, ids: string[]) {
  qc.setQueryData<SdrData>(["comercial-sdr"], (d) => d && { ...d, fila: d.fila.map((f) => ids.includes(f.leadId) && f.aprovar ? { ...f, aprovar: { ...f.aprovar, done: "pedido" } } : f) });
}
const emContato = (r: Row) => r.tags.includes("Respondeu") || r.c2?.lastFrom === "lead";
const FILTROS: [string, string][] = [["todos", "A decidir"], ["aprovados", "Aprovados hoje"], ["aligar", "A fazer"], ["naoatendeu", "Não atendeu"], ["feitos", "Contato feito"], ["correcao", "Com correção"]];
const DONE = ["reuniao", "perdido", "venda"];
/** Toque da cadência de cada etapa (copy aprovada em 05/11, nota "Copy do 1º contato…"). */
const TOQUE: Record<string, string> = {
  "NOVO LEAD": "1º contato · T1", D0: "1º contato · T1", D1: "D1 · tentei te ligar", D2: "D2 · vídeo do Kaue", D3: "D3 · case de cliente",
  D4: "sem toque (só ligação)", D5: "D5 · aula da comunidade", D6: "sem toque (só ligação)", D7: "D7 · encerramento",
};
/**
 * Templates enviados à Meta em 05/11 (nota "Copy do 1º contato…" no CÉREBRO): texto do rascunho aprovado, para que serve,
 * quando sai, em que etapa entra e por qual número ele é julgado. O status vivo da Meta e os envios ainda não chegam ao painel.
 */
type PeriodData = {
  period: { from: string; to: string; days: number }; funnel: { label: string; count: number; detail?: string }[];
  speed: { medianShift: number | null; medianOff: number | null; base: number; underTarget: number | null; noContact: number };
  touch: SdrData["touch"]; losses: { reason: string; n: number }[]; calls: { total: number; atendeu: number }; byHour: { hour: number; inbound: number; outbound: number }[];
};
type Tpl = { id: string; nome: string; etapa: string | null; quando: string; objetivo: string; texto: string; botoes: string; metrica: string };
const TEMPLATES: Tpl[] = [
  { id: "mm_contato_expediente_v1", nome: "1º contato · expediente", etapa: "NOVO LEAD", quando: "Na hora em que o lead preenche o quiz, de 8h15 às 17h30",
    objetivo: "Falar com o lead nos primeiros minutos e marcar a ligação de diagnóstico", texto: "Oi {nome}, tudo bem? Aqui é o Henrique, da Mercado Mind. Acabei de ver que você preencheu o nosso quiz sobre o seu Mercado Livre e quero te ligar rapidinho, uns 5 minutos, pra entender melhor sua operação e já deixar o seu caso com prioridade aqui com a gente. Qual horário fica bom pra você?",
    botoes: "Pode ser agora · Mais tarde hoje · Amanhã", metrica: "% que toca num botão ou responde, e % com ligação feita no mesmo dia" },
  { id: "mm_contato_fora_expediente_v1", nome: "1º contato · fora do horário", etapa: "NOVO LEAD", quando: "Lead que chega à noite, de madrugada ou no fim de semana",
    objetivo: "Não deixar o lead esfriar até a abertura e já sair com horário escolhido", texto: "Oi {nome}, tudo bem? Aqui é o Henrique, da Mercado Mind. Vi que você preencheu o nosso quiz sobre o seu Mercado Livre. Amanhã, a partir das 8h15, te ligo rapidinho, uns 5 minutos, pra entender sua operação. Qual horário fica melhor pra você?",
    botoes: "Logo cedo · Fim da manhã · À tarde", metrica: "% que escolhe um horário antes da abertura e % atendido no horário escolhido" },
  { id: "mm_quiz_abandonado_v1", nome: "Quiz abandonado", etapa: null, quando: "Quem começou o quiz e não terminou",
    objetivo: "Recuperar o lead que desistiu no meio do formulário", texto: "Oi {nome}, tudo bem? Aqui é o Henrique, da Mercado Mind. Vi que você começou o nosso quiz sobre o Mercado Livre e não chegou ao final. Aconteceu alguma coisa? Se preferir, te ligo rapidinho e a gente resolve por aqui mesmo.",
    botoes: "Pode me ligar · Tenho uma dúvida · Prefiro por aqui", metrica: "% recuperado (respondeu ou terminou o quiz). Esses leads ficam fora das contas do funil" },
  { id: "mm_contato_100k_v1", nome: "1º contato · 100k+", etapa: "NOVO LEAD", quando: "Lead que declara faturamento de R$ 100 mil ou mais (assina o Kaue)",
    objetivo: "Tratar o lead grande com prioridade e levar a reunião presencial ou por vídeo", texto: "Reconhece o faturamento e o formulário, diz que esse perfil recebe prioridade porque pede diagnóstico mais profundo e pergunta se pode explicar. Depois, em texto livre: visita, escritório ou vídeo.",
    botoes: "Pode explicar · Prefiro por ligação", metrica: "% que vai para reunião (presencial ou vídeo) e vendas desse grupo" },
  { id: "mm_cadencia_d1_v1", nome: "D1 · tentei te ligar", etapa: "D1", quando: "Dia seguinte, quando a ligação não foi atendida",
    objetivo: "Converter a ligação perdida em horário marcado", texto: "Oi {nome}, tentei te ligar agora há pouco e não consegui falar. Qual horário é melhor pra eu te ligar?",
    botoes: "Pode ligar agora · Mais tarde hoje · Amanhã cedo", metrica: "% que responde no D1 e % que vira reunião" },
  { id: "mm_cadencia_d2_v1", nome: "D2 · vídeo do Kaue", etapa: "D2", quando: "Segundo dia sem resposta",
    objetivo: "Dar valor antes de pedir de novo: vídeo recente do Kaue", texto: "Oi {nome}! Saiu um vídeo novo no perfil do Kaue que tem tudo a ver com quem vende no Mercado Livre: {link}. Dá uma olhada e me conta o que achou.",
    botoes: "Já vi, gostei · Pode me ligar", metrica: "% que responde e % que pede ligação" },
  { id: "mm_cadencia_d3_v1", nome: "D3 · case de cliente", etapa: "D3", quando: "Terceiro dia sem resposta",
    objetivo: "Prova: caso real de cliente parecido com o lead", texto: "Oi {nome}, separei um caso de cliente que lembra bem o seu momento: {resumo} {link}. Quer que eu te explique como foi?",
    botoes: "Quero saber · Pode me ligar", metrica: "% que responde e % que vai para reunião" },
  { id: "mm_cadencia_d5_vespera_v1", nome: "D5 · véspera da aula", etapa: "D5", quando: "Véspera da aula aberta da comunidade",
    objetivo: "Trazer o lead frio para a aula aberta", texto: "Oi {nome}, amanhã tem aula aberta na nossa comunidade de vendedores do Mercado Livre. Quer que eu te mande o acesso?",
    botoes: "Quero o acesso · Pode me ligar", metrica: "% que pede o acesso e % que assiste" },
  { id: "mm_cadencia_d5_dia_v1", nome: "D5 · dia da aula", etapa: "D5", quando: "No dia da aula, para quem pediu o acesso",
    objetivo: "Entregar o acesso e lembrar do horário", texto: "Hoje tem aula às {hora}. Aqui o acesso: {link}", botoes: "—", metrica: "% que entra na aula" },
  { id: "mm_cadencia_d7_v1", nome: "D7 · encerramento", etapa: "D7", quando: "Último toque da cadência",
    objetivo: "Encerrar com a porta aberta, sem pressão", texto: "Oi {nome}, não consegui falar contigo nesses dias. Fico por aqui se o momento mudar, é só me chamar. A conversa rápida de diagnóstico continua de pé.",
    botoes: "Pode me ligar", metrica: "% que volta a responder depois do encerramento" },
];
const usd = (n: number) => `US$ ${n.toLocaleString("pt-BR", { minimumFractionDigits: n < 1 ? 4 : 2, maximumFractionDigits: n < 1 ? 4 : 2 })}`;
const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const hhmm = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
const ddmmhh = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const mins = (m: number | null) => (m == null ? "—" : m < 60 ? `${m} min` : m < 1440 ? `${Math.floor(m / 60)}h${String(m % 60).padStart(2, "0")}` : `${Math.round((m / 1440) * 10) / 10} dias`);
const since = (iso: string) => mins(Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000)));

function Pill({ className, children }: { className?: string; children: React.ReactNode }) {
  return <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold", className)}>{children}</span>;
}
function Box({ title, sub, right, children, className, ajuda }: { title: string; sub?: string; right?: React.ReactNode; children: React.ReactNode; className?: string; ajuda?: React.ReactNode }) {
  return <Card className={cn("min-w-0 border-slate-200 shadow-sm", className)}>
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
      <div className="min-w-0"><h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">{title}{ajuda && <Ajuda titulo={title.split(" · ")[0]}>{ajuda}</Ajuda>}</h2>{sub && <p className="text-xs text-slate-500">{sub}</p>}</div>
      {right}
    </div>
    {children}
  </Card>;
}
/** Bloco sem fonte de dados: diz o que falta, sem número inventado. */
function SemFonte({ children }: { children: React.ReactNode }) {
  return <div className="m-4 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-3 text-sm text-slate-600"><b className="text-slate-800">Sem dados ainda.</b> {children}</div>;
}
function Kpi({ title, value, sub, tone, bar }: { title: string; value: string; sub?: string; tone?: string; bar?: number }) {
  return <Card className="min-w-0 border-slate-200 shadow-sm"><CardContent className="flex flex-col gap-1 p-4">
    <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{title}</p>
    <p className={cn("font-bold tabular-nums text-slate-900 [font-size:clamp(1.05rem,1.5vw,1.4rem)]", tone)}>{value}</p>
    {bar != null && <div className="h-2 overflow-hidden rounded-full border border-slate-200 bg-slate-100"><div className="h-full rounded-full bg-blue-700" style={{ width: `${Math.min(100, bar)}%` }} /></div>}
    {sub && <p className="text-xs text-slate-500">{sub}</p>}
  </CardContent></Card>;
}
function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return <button type="button" onClick={onClick} className={cn("rounded-full border px-3 py-1 text-xs font-semibold", on ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-500 hover:border-slate-300")}>{children}</button>;
}
function Bars({ rows, color }: { rows: { label: string; count: number; note?: string }[]; color: (i: number) => string }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return <div className="space-y-2">{rows.map((r, i) => <div key={r.label} className="grid grid-cols-[minmax(6rem,9.5rem)_1fr_6rem] items-center gap-3 text-sm">
    <span className="truncate text-slate-700">{r.label}</span>
    <div className="h-7 overflow-hidden rounded-md border border-slate-200 bg-slate-100">{r.count > 0 && <div className="flex h-full items-center rounded-md pl-2 text-xs font-bold text-white" style={{ width: `${Math.max(8, (r.count / max) * 100)}%`, background: color(i) }}>{r.count}</div>}</div>
    <span className="text-right text-xs text-slate-500">{r.count === 0 ? "0" : r.note || ""}</span>
  </div>)}</div>;
}
const th = "whitespace-nowrap border-b border-slate-200 px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-slate-400";
const td = "border-b border-slate-100 px-3 py-2.5 align-middle";

export type Row = { ap?: Aprov; pergunta?: Act; call?: Act; c2?: Ctx; fromCrm: boolean; id: string; url: string; n: string; c: string; g: string; fat: string; ad: string; de: string; para: string; moved: boolean; st: string; reason: string | null; tags: string[]; q: string; cor: string; corSt: string; prop?: Proposal; corErr?: string; move?: { to: string; at: string } };

/** Comercial › Operação SDR: a fila do dia do Henrique e o controle das automações, lado a lado com o Claude. Só dados reais. */
export default function ComercialSdr() {
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const tab = TABS.some(([k]) => k === params.get("aba")) ? params.get("aba")! : "fila";
  const q = useQuery<SdrData>({ queryKey: ["comercial-sdr"], queryFn: () => apiRequest("/api/comercial/sdr", { noCache: true }) as Promise<SdrData>, refetchInterval: 60_000, retry: false, refetchOnWindowFocus: true });
  const d = q.data;
  const [ficha, setFicha] = useState<{ id: string; name: string } | null>(null);
  // Atualização automática: confere o "pulso" do servidor a cada 4 s e só recarrega a tela quando algo mudou.
  const pulse = useRef<string | null>(null);
  const [live, setLive] = useState<"ok" | "erro">("ok");
  useEffect(() => {
    let alive = true;
    const tick = async () => {
      try {
        const r = await apiRequest("/api/comercial/sdr/pulso", { noCache: true }) as { v: string };
        if (!alive) return;
        setLive("ok");
        if (pulse.current !== null && pulse.current !== r.v) { qc.invalidateQueries({ queryKey: ["comercial-sdr"] }); qc.invalidateQueries({ queryKey: ["sdr-agenda"] }); qc.invalidateQueries({ queryKey: ["sdr-ficha"] }); qc.invalidateQueries({ queryKey: ["sdr-revisao"] }); }
        pulse.current = r.v;
      } catch { if (alive) setLive("erro"); }
    };
    tick();
    const t = setInterval(() => { if (!document.hidden) tick(); }, 4000);
    return () => { alive = false; clearInterval(t); };
  }, []);
  const [menu, setMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => { const f = (e: MouseEvent) => { if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenu(false); }; document.addEventListener("mousedown", f); return () => document.removeEventListener("mousedown", f); }, []);

  const rows: Row[] = useMemo(() => {
    // Avanço de etapa que a última rodada pronta propôs para cada lead (simulação).
    const last = [...(d?.rounds || [])].reverse().find((r) => r.status === "pronta" && r.details?.moves);
    const moves = new Map((last?.details?.moves || []).map((m) => [m.leadId, { to: m.to, at: last!.at }]));
    return (d?.fila || []).map((f) => {
    const cor = d!.corrections[f.leadId], res = d!.results[f.leadId];
    return {
      id: f.leadId, url: f.url, n: f.name, c: `Entrou ${ddmmhh(f.createdAt)}`, g: f.group, fat: f.revenue, ad: f.ad || f.campaign || "—",
      // Status: o CRM manda em venda, reunião e perdido; o clique do Henrique cobre o resto (não atendeu, atendeu).
      fromCrm: !!f.crm, de: f.movedToday ? f.fromStage || f.stage : f.stage, para: f.crm?.stage || f.stage, moved: f.movedToday || !!f.crm, st: f.crm?.status || res?.result || "aligar", reason: res?.reason || null, tags: f.tags,
      call: (d!.activities?.ligar || []).find((a) => a.leadId === f.leadId), c2: d!.context?.[f.leadId],
      pergunta: (d!.activities?.responder || []).find((a) => a.leadId === f.leadId && !a.done),
      ap: f.aprovar, q: f.reason, cor: cor?.text || "", corSt: cor?.status || "", prop: cor?.proposal, corErr: cor?.error, move: moves.get(f.leadId),
    };
  });
  }, [d]);

  const espera = useEspera(d, rows);
  const contagem = useMemo(() => { if (!d) return { primeiro: 0, contato: 0, sugestoes: 0 }; const f = montarFluxo(rows, d); return { primeiro: f.primeiro.length, contato: f.respondeu.length + f.aguardando.length, sugestoes: rows.filter((r) => r.ap && !r.ap.done && (r.ap.to || r.ap.tags.length || r.ap.note)).length }; }, [d, rows]);

  // Transcrição dos áudios: enquanto a tela está aberta e há áudio na fila, a API transcreve 2 por vez com a chave do painel.
  const audioPending = d?.audio?.pending || 0, audioReady = !!d?.audio?.ready;
  useEffect(() => {
    if (!audioPending || !audioReady) return;
    let alive = true;
    const tick = async () => { try { await apiPost("/api/comercial/sdr/transcrever"); if (alive) qc.invalidateQueries({ queryKey: ["comercial-sdr"] }); } catch { /* tenta no próximo ciclo */ } };
    tick();
    const t = setInterval(tick, 40_000);
    return () => { alive = false; clearInterval(t); };
  }, [audioPending > 0, audioReady]);
  const lastRound = d?.rounds.at(-1);
  const running = lastRound && (lastRound.status === "pedido" || lastRound.status === "andamento");
  async function pedir(scope: string, target = alvo) {
    setMenu(false);
    try { await apiPost("/api/comercial/sdr/rodada", { scope, target }); toast.success("Pedido de rodada criado."); qc.invalidateQueries({ queryKey: ["comercial-sdr"] }); }
    catch (e) { toast.error((e as Error).message || "Não foi possível pedir a rodada."); }
  }
  const [alvo, setAlvo] = useState("fila");

  return (
    <FichaProvider value={setFicha}>
    <div className="space-y-5 p-4 md:p-6">
      <LeadFicha lead={ficha} onClose={() => setFicha(null)} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-lg font-bold text-slate-900">Comercial · Operação SDR</h1>
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
          <span title="A tela confere mudanças a cada 4 segundos" className={cn("inline-flex items-center gap-1 font-semibold", live === "ok" ? "text-emerald-700" : "text-red-600")}><span className={cn("h-2 w-2 rounded-full", live === "ok" ? "animate-pulse bg-emerald-500" : "bg-red-500")} />{live === "ok" ? "Ao vivo" : "Sem conexão"}</span>
          {d?.chegandoAt && <span title="Leads novos e conversas são conferidos a cada 30 segundos">Leads e conversas checados às {new Date(d.chegandoAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</span>}{d?.updatedAt && <span title="Sincronização completa do cadastro (etapas, etiquetas, campos), de hora em hora" className="text-slate-400">· cadastro completo {ddmmhh(d.updatedAt)}</span>}
          {audioPending > 0 && <Pill className={audioReady ? "bg-sky-50 text-sky-800" : "bg-amber-50 text-amber-800"}>{audioReady ? <><Loader2 className="h-3 w-3 animate-spin" />transcrevendo {audioPending} áudio(s)</> : `${audioPending} áudio(s) sem chave de transcrição`}</Pill>}
          {lastRound ? <button type="button" onClick={() => setParams({ aba: "rodadas" }, { replace: true })} title="Ver o progresso da rodada"><Pill className={RST[lastRound.status][1]}>{running && <Loader2 className="h-3 w-3 animate-spin" />}Rodada {hhmm(lastRound.at)} · {RST[lastRound.status][0]}{running && <Elapsed from={lastRound.at} />}</Pill></button> : <span>Nenhuma rodada manual hoje</span>}
          <div className="relative" ref={menuRef}>
            <Button size="sm" onClick={() => setMenu((m) => !m)} disabled={!!running} aria-expanded={menu}>Atualizar <ChevronDown className="ml-1 h-3.5 w-3.5" /></Button>
            {menu && <div className="absolute right-0 top-[calc(100%+6px)] z-20 w-80 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl">
              <div className="flex flex-col gap-1 px-2.5 pb-2 pt-1.5"><label htmlFor="sdr-alvo" className="text-xs font-semibold uppercase tracking-wide text-slate-500">Sobre quem</label>
                <select id="sdr-alvo" value={alvo} onChange={(e) => setAlvo(e.target.value)} className="rounded-md border border-slate-200 bg-white px-2 py-1.5 text-sm">{ROUND_TARGETS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
                <span className="text-xs text-slate-500">A fila de hoje junta Grupo A, 100k+ e quem mais estiver ligado nas Configurações.</span></div>
              <hr className="my-1 border-slate-100" />
              {SCOPES.map(([k, t, s], i) => <div key={k}>{i === 1 && <hr className="my-1 border-slate-100" />}<button type="button" onClick={() => pedir(k)} className="flex w-full flex-col items-start rounded-lg px-2.5 py-2 text-left hover:bg-slate-50"><b className="text-sm text-slate-900">{t}</b><span className="text-xs text-slate-500">{s}</span></button></div>)}
            </div>}
          </div>
        </div>
      </div>

      {d && <AvisoLigacao d={d} rows={rows} verTodos={() => setParams({ aba: "contato" }, { replace: true })} />}
      <nav className="flex gap-1 overflow-x-auto border-b border-slate-200" role="tablist">
        {TABS.map(([k, t]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setParams({ aba: k }, { replace: true })}
          className={cn("whitespace-nowrap border-b-2 px-3.5 py-2.5 text-sm font-bold", tab === k ? "border-blue-700 text-slate-900" : "border-transparent text-slate-500 hover:text-slate-700")}>
          {t}{d && <SeloAba n={k === "fila" ? contagem.primeiro : k === "contato" ? (espera.importantes.length || contagem.contato) : k === "agenda" ? espera.pendentesAgenda : k === "mudancas" ? contagem.sugestoes : 0}
            tom={k === "contato" && espera.importantes.length ? "red" : k === "agenda" && espera.pendentesAgenda ? "blue" : "leve"}
            title={k === "fila" ? "Leads ainda sem contato hoje" : k === "contato" ? (espera.importantes.length ? "Leads esperando a sua resposta" : "Leads em conversa (nenhum esperando você)") : k === "agenda" ? "Ligações marcadas para hoje, atrasadas ou com resposta esperando" : "Sugestões da IA esperando aprovação"} />}</button>)}
      </nav>

      {q.isLoading ? <div className="flex min-h-[220px] items-center justify-center"><Loader2 className="h-7 w-7 animate-spin text-blue-600" /></div>
        : q.error ? <Card className="border-amber-200 bg-amber-50"><CardContent className="p-4 text-sm text-amber-800">{(q.error as Error).message || "Erro ao carregar."}</CardContent></Card>
        : d && <>
          {tab === "fila" && <FilaTab rows={rows} d={d} pedir={pedir} />}
          {tab === "contato" && <ContatoTab rows={rows} d={d} />}
          {tab === "mudancas" && <MudancasTab rows={rows} d={d} />}
          {tab === "agenda" && <AgendaTab />}
          {tab === "cadencia" && <CadenciaTab isAdmin={!!d.isAdmin} />}
          {tab === "ia" && <IaTab isAdmin={!!d.isAdmin} />}
          {tab === "automacoes" && <AutomacoesTab d={d} />}
          {tab === "custos" && <CustosTab d={d} />}
          {tab === "conversas" && <ConversasTab d={d} />}
          {tab === "rodadas" && <RodadasTab rounds={d.rounds} />}
          {tab === "config" && <ConfigTab cfg={d.config} history={d.history} isAdmin={!!d.isAdmin} />}
        </>}
    </div>
    </FichaProvider>
  );
}

/* ---------- Fila do dia ---------- */
/** Dias úteis (seg–sex) de hoje até o fim do mês, em Brasília. */
function diasUteisRestantes(day: string) {
  const [y, m, dd] = day.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  let n = 0;
  for (let i = dd; i <= last; i++) { const w = new Date(Date.UTC(y, m - 1, i)).getUTCDay(); if (w > 0 && w < 6) n++; }
  return Math.max(1, n);
}
/** Meta do mês × ritmo: quantas vendas faltam e quantos contatos por dia isso pede, com as taxas reais (ou de referência). */
/** Passo a passo do dia (fica fechado depois da primeira vez; a preferência fica só neste navegador). */
function ComoUsar({ ini }: { ini: string }) {
  const [open, setOpen] = useState(() => { try { return localStorage.getItem("sdr-como-usar") !== "fechado"; } catch { return true; } });
  const toggle = () => { setOpen(!open); try { localStorage.setItem("sdr-como-usar", open ? "fechado" : "aberto"); } catch { /* sem armazenamento */ } };
  return <div className="rounded-lg border border-blue-200 bg-blue-50/60">
    <button type="button" onClick={toggle} aria-expanded={open} className="flex w-full items-center justify-between px-4 py-2.5 text-left text-sm font-semibold text-blue-900">Como usar a lista do dia<ChevronDown className={cn("h-4 w-4 transition", open && "rotate-180")} /></button>
    {open && <ol className="list-decimal space-y-1.5 px-9 pb-4 text-[13px] text-slate-700">
      <li><b>Às 07:36</b> a rotina cria no DataCrazy as atividades "Ligar" do dia. <b>Às {ini}</b> a lista fecha e não muda mais durante o dia.</li>
      <li><b>Comece por "Acabou de chegar"</b>: quem preencheu o formulário agora. Use "Copiar 1ª mensagem", mande no WhatsApp e ligue.</li>
      <li><b>Depois a lista, de cima para baixo.</b> Abra o lead, leia a visão da IA e a mensagem sugerida, e faça o contato.</li>
      <li><b>Marque o resultado no lead</b> (Não atendeu, Atendeu, Reunião ou Perdido com o motivo). Salva na hora, não precisa esperar rodada.</li>
      <li><b>Atividade "Ligar" no DataCrazy:</b> por enquanto, conclua e escreva o resultado lá, como sempre. Quando a gravação do painel no CRM for ligada, o resultado que você marca aqui vai para a atividade, e a rotina das 07:36 do dia seguinte aplica no card e conclui sozinha.</li>
      <li><b>Algo errado no card?</b> Escreva no campo de correção. A IA lê na próxima rodada e propõe como atualizar.</li>
      <li><b>Revise e aprove.</b> Em cada lead, o quadro "Para aprovar" mostra o que vai mudar no card: etapa (ex.: D1 → D2 para amanhã), tag e nota. Confere e clica em Aprovar. Se aparecer "Falta", faça o que pede antes (contato ou resultado). No fim do dia, "Aprovar os prontos" aprova todos de uma vez.</li>
      <li><b>Zerou a lista?</b> Clique em "Puxar mais 5".</li>
    </ol>}
  </div>;
}

function RitmoMeta({ d }: { d: SdrData }) {
  const cfg = d.config, sc = d.metrics.score, g = d.goal;
  const day = g?.day || new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
  const faltamVendas = Math.max(0, cfg.vendas - sc.wonMonth);
  const dias = diasUteisRestantes(day);
  const rev = g?.revenue, meet = g?.meetings;
  const hoje = d.metrics.activity?.[d.metrics.activity.length - 1];
  // Só números realizados contra a meta. Nenhuma projeção com taxa de conversão (decisão do Kaue, 05/11).
  return <Box title="Meta do mês" sub="Faturamento e reuniões vêm da aba Meta (Asaas e CRM). Vendas contam todas as fechadas no mês.">
    <div className="grid gap-3 p-4 [grid-template-columns:repeat(auto-fit,minmax(150px,1fr))]">
      <Kpi title="Faturamento do mês" value={rev?.realized != null ? brl(rev.realized) : "—"} sub={rev?.goal ? `meta ${brl(rev.goal)} · faltam ${brl(rev.missingToGoal || 0)}` : "meta não cadastrada na aba Meta"} bar={rev?.goal && rev.realized != null ? (rev.realized / rev.goal) * 100 : undefined} />
      <Kpi title="Vendas novas" value={`${sc.wonMonth} / ${cfg.vendas}`} sub={`faltam ${faltamVendas} · ${dias} dias úteis`} bar={(sc.wonMonth / Math.max(1, cfg.vendas)) * 100} />
      <Kpi title="Reuniões no mês" value={meet ? `${meet.actual}${meet.goal ? ` / ${meet.goal}` : ""}` : String(sc.meetingsMonth)} sub={meet?.goal ? "meta da aba Meta" : "leads do mês com reunião"} bar={meet?.goal ? (meet.actual / meet.goal) * 100 : undefined} />
      <Kpi title="Leads chamados hoje" value={`${hoje?.leadsMessaged || 0} / ${cfg.lig}`} sub="meta de contatos por dia (Configurações)" bar={((hoje?.leadsMessaged || 0) / Math.max(1, cfg.lig)) * 100} />
    </div>
  </Box>;
}

/** Contador no rótulo da aba: colorido = precisa de você agora; cinza claro = só quantos há. Zero não aparece. */
function SeloAba({ n, tom, title }: { n: number; tom: "red" | "blue" | "leve"; title: string }) {
  if (!n) return null;
  return <span title={title} className={cn("ml-1.5 inline-flex min-w-[18px] items-center justify-center rounded-full px-1.5 text-[11px] font-bold", tom === "red" ? "bg-red-600 text-white" : tom === "blue" ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-400")}>{n}</span>;
}

/** Quem já respondeu: sai da fila do dia e fica aqui, como a etapa "em contato" do DataCrazy. Se a IA leu um agendamento na conversa, a mudança aparece pronta para aprovar. */
function ContatoTab({ rows, d }: { rows: Row[]; d: SdrData }) {
  const [aberto, setAberto] = useState<string | null>(null);
  const abrirFicha = useFicha();
  const noContato = rows.filter(emContato).sort((a, b) => String(a.c2?.waitingSince || "z").localeCompare(String(b.c2?.waitingSince || "z")));
  const ids = new Set(rows.map((r) => r.id));
  const novos = (d.chegando || []).filter((c) => c.lastIn && !ids.has(c.leadId)).sort((a, b) => String(b.lastIn!.at).localeCompare(String(a.lastIn!.at)));
  const qc = useQueryClient();
  async function resultado(r: Row, st: string, reason?: string) {
    try { await apiPost("/api/comercial/sdr/resultado", { leadId: r.id, result: st, reason }); toast.success(`${r.n}: ${ST[st][0]}`); qc.invalidateQueries({ queryKey: ["comercial-sdr"] }); } catch (e) { toast.error((e as Error).message); }
  }
  async function corrigir(r: Row, text: string) {
    if (!text.trim()) { toast.error("Escreva a correção antes de salvar."); return; }
    try { await apiPost("/api/comercial/sdr/correcao", { leadId: r.id, text }); toast.success("Salvo. Entra na próxima rodada."); qc.invalidateQueries({ queryKey: ["comercial-sdr"] }); } catch (e) { toast.error((e as Error).message); }
  }
  const fluxo = montarFluxo(rows, d);
  const aguardando = fluxo.aguardando;
  const prontosDia = aguardando.filter((i) => i.row?.ap && !i.row.ap.missing && !i.row.ap.done && i.row.ap.to);
  const [fechando, setFechando] = useState(false);
  async function fecharDia() {
    if (!window.confirm(`Mover ${prontosDia.length} leads sem resposta para a próxima etapa? ${prontosDia.map((i) => `${i.name} (${i.row!.ap!.from} → ${i.row!.ap!.to})`).join("; ")}`)) return;
    setFechando(true);
    marcarAprovado(qc, prontosDia.map((i) => i.id));
    try {
      const out: { results: { status: string }[] } = await apiPost("/api/comercial/sdr/aprovar", { items: prontosDia.map((i) => ({ leadId: i.id, to: i.row!.ap!.to })) });
      const erros = out.results.filter((x) => x.status === "erro").length;
      toast.success(`${out.results.length - erros} leads foram para a próxima etapa${erros ? ` · ${erros} com problema` : ""}.`);
    } catch (e) { toast.error((e as Error).message); qc.invalidateQueries({ queryKey: ["comercial-sdr"] }); } finally { setFechando(false); }
  }
  const comSugestao = noContato.filter((r) => r.ap && !r.ap.done && (r.ap.to || r.ap.tags.length || r.ap.note));
  return <div className="space-y-4">
    <EmContatoPainel rows={rows} d={d} tentei={aguardando.length} />
    {aguardando.length > 0 && <div id="tentei-falar"><Box title={`Tentei falar · aguardando resposta · ${aguardando.length}`} ajuda={<><p>Leads que já receberam ligação e mensagem hoje e ainda não responderam.</p><p>Ficam aqui até o fim do dia. Sem resposta, <b>Fechar o dia</b> move todos para a próxima etapa (D1, D2…). Se responderem, sobem para a lista de cima.</p></>} sub="Já recebeu ligação e mensagem hoje e ainda não respondeu. Sem resposta até o fim do dia, avança para a próxima etapa."
      right={prontosDia.length > 0 ? <Button size="sm" className="h-8" disabled={fechando} onClick={fecharDia}>Fechar o dia · mover {prontosDia.length}</Button> : undefined}>
      {aguardando.map((i) => i.row ? <LeadRow key={i.id} r={i.row} pos={aguardando.indexOf(i) + 1} open={aberto === i.id} toggle={() => setAberto(aberto === i.id ? null : i.id)} onResult={resultado} onCorrect={corrigir} />
        : <div key={i.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 text-sm"><div><b>{i.name}</b> <span className="text-xs text-slate-500">{i.group} · {i.fat} · NOVO LEAD</span></div>
          <Button size="sm" variant="outline" className="h-8" onClick={() => abrirFicha({ id: i.id, name: i.name })}>Abrir ficha</Button></div>)}
    </Box></div>}
    {comSugestao.length > 0 && <Box title={`Sugestões da IA para aprovar · ${comSugestao.length}`} ajuda={<><p>A IA leu a conversa e sugere mudar a etapa, as etiquetas ou a nota do lead no CRM. Nada muda sem você aprovar.</p></>} sub="Abra o lead para ver o que a IA entendeu da conversa e aprovar a mudança.">
      {comSugestao.map((r) => <LeadRow key={r.id} r={r} pos={comSugestao.indexOf(r) + 1} open={aberto === r.id} toggle={() => setAberto(aberto === r.id ? null : r.id)} onResult={resultado} onCorrect={corrigir} />)}
    </Box>}
  </div>;
}

function FilaTab({ rows, d, pedir }: { rows: Row[]; d: SdrData; pedir: (s: string, target?: string) => Promise<void> }) {
  const qc = useQueryClient();
  const cfg = d.config;
  const [filtro, setFiltro] = useState("todos");
  const [aberto, setAberto] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [modo, setModoState] = useState<"foco" | "lista">(() => { try { return localStorage.getItem("sdr-modo") === "lista" ? "lista" : "foco"; } catch { return "foco"; } });
  const setModo = (m: "foco" | "lista") => { setModoState(m); try { localStorage.setItem("sdr-modo", m); } catch { /* sem armazenamento */ } };
  const fluxo = useMemo(() => montarFluxo(rows, d), [rows, d]);
  const msgHoje = new Set(d.metrics.activity?.[d.metrics.activity.length - 1]?.leadIds || []);
  const contatado = (r: Row) => r.st !== "aligar" || !!r.call?.done || msgHoje.has(r.id);
  const passa = (r: Row) => filtro === "todos" ? !r.ap?.done && !emContato(r) : filtro === "aprovados" ? !!r.ap?.done : filtro === "feitos" ? contatado(r) : filtro === "aligar" ? !contatado(r) : filtro === "correcao" ? !!r.cor : r.st === filtro;
  const visiveis = rows.filter(passa);
  // "Feito" = contato feito hoje: resultado marcado no painel, CRM com reunião/venda/perda, atividade "Ligar" concluída no
  // DataCrazy ou mensagem nossa enviada hoje pelo WhatsApp (o que o Henrique faz fora do painel também conta).
  const feitos = rows.filter(contatado).length;
  const semResultado = rows.filter((r) => r.call?.done && r.st === "aligar").length;
  const esperando = rows.filter((r) => r.c2?.lastFrom === "lead" && r.c2.waitingSince && Date.now() - Date.parse(r.c2.waitingSince) > 2 * 3600_000).length;
  const perguntasAbertas = (d.activities?.responder || []).filter((q) => !q.done).length;
  const hoje = d.metrics.activity?.[d.metrics.activity.length - 1];
  const reunioesHoje = (d.closer || []).filter((x) => x.to === "Reunião agendada").length;
  const vendasHoje = (d.closer || []).filter((x) => x.won).length;

  // Prontos para aprovar: contato feito, nada faltando e ainda não aprovados hoje.
  const prontos = rows.filter((r) => r.ap && !r.ap.missing && !r.ap.done && (r.ap.to || r.ap.tags.length || r.ap.note));
  async function aprovarTodos() {
    const mudam = prontos.filter((r) => r.ap!.to).length;
    if (!window.confirm(`Aprovar ${prontos.length} leads (${mudam} mudam de etapa)? Confira antes: ${prontos.map((r) => `${r.n} (${r.ap!.to ? `${r.ap!.from} → ${r.ap!.to}` : r.ap!.from})`).join("; ")}`)) return;
    setBusy(true);
    marcarAprovado(qc, prontos.map((r) => r.id));
    try {
      const out: { results: { leadId: string; status: string; error?: string }[] } = await apiPost("/api/comercial/sdr/aprovar", { items: prontos.map((r) => ({ leadId: r.id, to: r.ap!.to })) });
      const erros = out.results.filter((x) => x.status === "erro");
      toast.success(`${out.results.length - erros.length} aprovados${erros.length ? ` · ${erros.length} com problema` : ""}.`);
      if (erros.length) qc.invalidateQueries({ queryKey: ["comercial-sdr"] });
    } catch (e) { toast.error((e as Error).message); qc.invalidateQueries({ queryKey: ["comercial-sdr"] }); } finally { setBusy(false); }
  }
  async function resultado(r: Row, st: string, reason?: string) {
    try {
      const out: { crm?: string } = await apiPost("/api/comercial/sdr/resultado", { leadId: r.id, result: st, reason });
      const crm = out?.crm === "limite" ? " · limite do dia: não foi ao CRM" : out?.crm === "erro" ? " · não foi ao CRM agora" : out?.crm === "repetido" ? "" : " · nota no CRM";
      toast.success(`${r.n}: ${ST[st][0]}${crm}`); qc.invalidateQueries({ queryKey: ["comercial-sdr"] }); }
    catch (e) { toast.error((e as Error).message); }
  }
  async function corrigir(r: Row, text: string, agora: boolean) {
    if (!text.trim()) { toast.error("Escreva a correção antes de salvar."); return; }
    try { await apiPost("/api/comercial/sdr/correcao", { leadId: r.id, text }); qc.invalidateQueries({ queryKey: ["comercial-sdr"] }); }
    catch (e) { toast.error((e as Error).message); return; }
    if (agora) await pedir("correcoes", "fila"); else toast.success("Salvo. Entra na próxima rodada.");
  }
  async function puxarMais() {
    setBusy(true);
    try { const r = await apiPost("/api/comercial/sdr/mais", { n: 5 }) as any; toast.success(`${r.added} lead(s) entraram no fim da lista.`); qc.invalidateQueries({ queryKey: ["comercial-sdr"] }); }
    catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }

  const seletor = <div className="flex items-center justify-between gap-2">
    <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5" role="group" aria-label="Modo de trabalho">
      {([["foco", "Um por vez"], ["lista", "Lista"]] as const).map(([k, t]) => <button key={k} type="button" aria-pressed={modo === k} onClick={() => setModo(k)}
        className={cn("rounded-md px-3.5 py-1.5 text-sm font-bold", modo === k ? "bg-slate-900 text-white" : "text-slate-500 hover:text-slate-800")}>{t}</button>)}</div>
    <span className="text-xs text-slate-500">{fluxo.primeiro.length} sem contato · {fluxo.aguardando.length + fluxo.respondeu.length} em contato</span>
  </div>;
  if (modo === "foco") return <div className="space-y-4">{seletor}<FocoErro><FocoView fila={fluxo.primeiro} contatadosHoje={fluxo.aguardando.length + fluxo.respondeu.length} total={fluxo.primeiro.length + fluxo.aguardando.length + fluxo.respondeu.length} d={d} /></FocoErro></div>;

  return <div className="space-y-4">
    {seletor}
    <ComoUsar ini={cfg.ini} />
    <RitmoMeta d={d} />

    <Box title="Hoje" sub="O que o Henrique já fez e o que está pendente">
      <div className="grid gap-3 p-4 [grid-template-columns:repeat(auto-fit,minmax(140px,1fr))]">
        <Kpi title="Contato feito na lista" value={`${feitos} / ${rows.length}`} sub={feitos === rows.length && rows.length ? "zerou a lista" : `${rows.length - feitos} a fazer · conta painel, ligação concluída e WhatsApp`} bar={(feitos / Math.max(1, rows.length)) * 100} tone={feitos === rows.length && rows.length ? "text-emerald-700" : undefined} />
        <Kpi title="Leads chamados no WhatsApp" value={String(hoje?.leadsMessaged || 0)} sub={`${hoje?.sent || 0} mensagens · meta ${cfg.lig}${d.unlinked?.items?.length ? ` · +${d.unlinked.items.length} conversas sem lead no CRM` : ""}`} />
        <Kpi title="Reuniões hoje" value={String(reunioesHoje)} sub={`meta ${cfg.reun} por dia`} tone={reunioesHoje >= cfg.reun ? "text-emerald-700" : "text-amber-700"} />
        <Kpi title="Vendas hoje" value={String(vendasHoje)} sub="fechadas no CRM" tone={vendasHoje ? "text-emerald-700" : undefined} />
      </div>
      {(semResultado || esperando || perguntasAbertas) ? <div className="flex flex-wrap gap-2 px-4 pb-4 text-sm">
        {semResultado > 0 && <button type="button" onClick={() => setFiltro("aligar")}><Pill className="bg-amber-50 text-amber-800">{semResultado} ligou e falta o resultado</Pill></button>}
        {esperando > 0 && <Pill className="bg-red-50 text-red-700">{esperando} da lista esperando a gente há 2 h+</Pill>}
        {perguntasAbertas > 0 && <Pill className="bg-amber-50 text-amber-800">{perguntasAbertas} pergunta(s) do Claude abertas (aparecem no lead)</Pill>}
      </div> : null}
    </Box>

    <AcabouDeChegar d={d} />

    <Box title={`Os ${rows.length} de hoje`} sub={`Uma lista por dia: fecha às ${cfg.ini} e não muda mais (só entra lead no fim, pela rotina ou por "Puxar mais"). Ordem: ${cfg.ordem.join(" → ")}.${d.filaFixedAt ? ` Montada às ${hhmm(d.filaFixedAt)}.` : ""}`}
      right={<div className="flex flex-wrap gap-1.5">{FILTROS.map(([k, t]) => <Chip key={k} on={filtro === k} onClick={() => setFiltro(k)}>{t}{k === "aprovados" ? ` ${rows.filter((r) => r.ap?.done).length}/${rows.length}` : k === "todos" ? ` ${rows.filter((r) => !r.ap?.done && !emContato(r)).length}` : ""}</Chip>)}</div>}>
      {!rows.length ? <p className="p-4 text-sm text-slate-500">Nenhum lead na fila agora. Use Atualizar → Só a fila do dia.</p>
        : !visiveis.length ? <p className="p-4 text-sm text-slate-500">Nenhum lead neste filtro.</p>
        : visiveis.map((r) => <LeadRow key={r.id} r={r} pos={rows.indexOf(r) + 1} open={aberto === r.id} toggle={() => setAberto(aberto === r.id ? null : r.id)} onResult={resultado} onCorrect={corrigir} />)}
      {rows.length > 0 && <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-4 py-3 text-sm">
        <span className="text-slate-500">{feitos === rows.length ? "Lista zerada. Quer seguir?" : "Quando a lista zerar, puxe mais leads pela mesma ordem."}</span>
        <span className="flex gap-2">{prontos.length > 0 && <Button size="sm" disabled={busy} onClick={aprovarTodos}>Aprovar os {prontos.length} prontos</Button>}
        <Button size="sm" variant={feitos === rows.length ? "default" : "outline"} disabled={busy} onClick={puxarMais}>Puxar mais 5</Button></span></div>}
    </Box>

    <AtividadeHenrique d={d} />
    <CloserHoje d={d} inFila={new Set(rows.map((r) => r.id))} />
    <Retirados d={d} inFila={new Set(rows.map((r) => r.id))} />
    <GravacoesCrm d={d} names={new Map(rows.map((r) => [r.id, r.n]))} />
  </div>;
}

export type Chegou = { leadId: string; name: string; createdAt: string; revenue: string; group: string; campaign: string | null; ad: string | null; firstContactAt: string | null; contactBy: string | null; url?: string | null; form?: { label: string; value: string }[]; lastIn?: { at: string; text: string } | null; lastOut?: { at: string; text: string } | null; inCount?: number; outCount?: number; /** Template/resposta automática já enviada (não é contato do Henrique). */ templateAt?: string | null };
const primeiroNome = (n: string) => n.trim().split(/\s+/)[0] || "";
/** Mensagem do 1º contato pronta para o Henrique copiar enquanto o template não é aprovado (texto do rascunho T1/T2). */
const msgT = (nome: string, fora: boolean) => fora
  ? `Oi ${primeiroNome(nome)}, tudo bem? Aqui é o Henrique, da Mercado Mind. Vi que você preencheu o nosso quiz sobre o seu Mercado Livre. Amanhã, a partir das 8h15, te ligo rapidinho, uns 5 minutos, pra entender sua operação. Qual horário fica melhor pra você?`
  : `Oi ${primeiroNome(nome)}, tudo bem? Aqui é o Henrique, da Mercado Mind. Acabei de ver que você preencheu o nosso quiz sobre o seu Mercado Livre e quero te ligar rapidinho, uns 5 minutos, pra entender melhor sua operação e já deixar o seu caso com prioridade aqui com a gente. Qual horário fica bom pra você?`;
const TIER: Record<string, number> = { "100k+": 3, "Grupo A": 2, "Sem dado": 1, "Grupo B": 0 };
const dur = (s: number) => s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : `${Math.floor(s / 3600)}h${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}`;

/** Leads das últimas 24 h, fora da lista do dia, com cronômetro até o primeiro contato. Passou de 24 h, vai para a lista. */
function AcabouDeChegar({ d }: { d: SdrData }) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(t); }, []);
  const abrirFicha = useFicha();
  const cfg = d.config, now = Date.now(), metaS = cfg.speed * 60;
  const itens = (d.chegando || []).map((c) => {
    const r = relogioDesde(c.createdAt, cfg.ini, cfg.fim, cfg.dias);
    const fim = c.firstContactAt ? Date.parse(c.firstContactAt) : now;
    return { ...c, fora: r.fora, espera: Math.max(0, Math.floor((fim - r.at) / 1000)), naoComecou: !c.firstContactAt && now < r.at, restaH: Math.max(0, Math.ceil((Date.parse(c.createdAt) + 86_400_000 - now) / 3600_000)) };
  }).sort((a, b) => Number(!!a.firstContactAt) - Number(!!b.firstContactAt) || (TIER[b.group] ?? 0) - (TIER[a.group] ?? 0) || b.createdAt.localeCompare(a.createdAt));
  const semContato = itens.filter((i) => !i.firstContactAt && !i.naoComecou), atrasados = semContato.filter((i) => i.espera > metaS);
  return <Box className={atrasados.length ? "border-red-300 ring-2 ring-red-200" : semContato.length ? "border-amber-300 ring-1 ring-amber-200" : undefined}
    title={`Acabou de chegar${itens.length ? ` · ${itens.length} em 24 h` : ""}`}
    sub={`Leads que preencheram o formulário nas últimas 24 h, na ordem de prioridade. Depois de 24 h, o lead passa para a lista.${d.chegandoAt ? ` Atualizado às ${hhmm(d.chegandoAt)}.` : ""}`}
    right={semContato.length > 0 ? <Pill className={atrasados.length ? "animate-pulse bg-red-600 text-white" : "bg-amber-100 text-amber-800"}>{semContato.length} aguardando retorno</Pill> : undefined}>
    {!itens.length ? <p className="p-4 text-sm text-slate-500">{d.chegandoAt ? "Nenhum lead novo nas últimas 24 h." : "Ainda não conferido. A rotina roda a cada 30 s."}</p>
      : itens.map((c) => {
        const ok = !!c.firstContactAt, late = !ok && !c.naoComecou && c.espera > metaS;
        return <div key={c.leadId} className={cn("grid gap-2 border-b border-slate-100 px-4 py-3 text-[13px] last:border-0 md:grid-cols-[minmax(0,1fr)_auto] md:items-center", late && "bg-red-50/70", !ok && !late && !c.naoComecou && "bg-amber-50/50")}>
          <div className="min-w-0">
            <p className="flex flex-wrap items-center gap-1.5 font-semibold">{c.name}
              <Pill className={c.group === "100k+" ? "bg-violet-100 text-violet-800" : c.group === "Grupo A" ? "bg-blue-100 text-blue-800" : "bg-slate-100 text-slate-600"}>{c.group}</Pill>
              <span className="font-normal text-slate-500">{c.revenue}</span>
              {c.templateAt && !c.firstContactAt && <Pill className="bg-sky-100 text-sky-800">Template enviado · falta o 1º contato</Pill>}</p>
            <p className="text-xs text-slate-500">Chegou às {hhmm(c.createdAt)} · <b className="tabular-nums text-slate-700">há {dur(Math.max(0, Math.floor((now - Date.parse(c.createdAt)) / 1000)))}</b>{c.campaign ? ` · ${c.campaign}` : ""} · vai para a lista em {c.restaH} h</p>
            {c.group === "100k+" && <p className="mt-1 text-xs font-semibold text-violet-700">100k+: fluxo do Kaue. O Henrique entra na ligação.</p>}
            {(() => { const fecha = c.lastIn ? Date.parse(c.lastIn.at) + 86_400_000 : 0, aberta = fecha > now + 60_000;
              return aberta ? <p className="mt-1"><span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-800">Pode responder pelo painel, sem custo · fecha às {hhmm(new Date(fecha).toISOString())}</span></p>
                : <p className="mt-1"><span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">{c.lastIn ? "Janela de 24 h fechada" : "Ainda não respondeu: só template ou o celular"}</span></p>; })()}
            <div className="mt-1.5 max-w-2xl text-xs">
              {c.lastIn ? <p className="rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-blue-900"><b>Respondeu às {hhmm(c.lastIn.at)}:</b> “{c.lastIn.text}”{(c.inCount || 0) > 1 ? ` · ${c.inCount} mensagens dele` : ""}</p>
                : c.lastOut || (c.outCount || 0) > 0 || c.firstContactAt ? <p className="rounded-md bg-slate-50 px-2.5 py-1.5 text-slate-600">{c.templateAt && !c.firstContactAt ? <><b className="text-sky-700">Template automático enviado às {hhmm(c.templateAt)}.</b> O Henrique ainda não ligou nem escreveu. </> : c.lastOut ? <>Última mensagem nossa às {hhmm(c.lastOut.at)}: “{c.lastOut.text.slice(0, 120)}”. </> : "Já houve contato. "}<b>Ele ainda não respondeu.</b></p>
                : c.templateAt ? <p className="rounded-md bg-slate-50 px-2.5 py-1.5 text-slate-600"><b className="text-sky-700">Template automático enviado às {hhmm(c.templateAt)}.</b> O Henrique ainda não ligou nem escreveu.</p>
                : Date.now() - Date.parse(c.createdAt) > 10 * 60_000 ? <p className="rounded-md border border-red-200 bg-red-50 px-2.5 py-1.5 font-semibold text-red-700">Nenhuma mensagem saiu para este lead (a automação de 1º contato não disparou). Use “Copiar 1ª mensagem” e mande pelo celular.</p> : null}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {ok ? <Pill className="bg-emerald-100 text-emerald-800">Retorno feito · {c.contactBy}</Pill>
              : c.naoComecou ? <Pill className="bg-slate-100 text-slate-600">chegou fora do horário · retorno a partir das {cfg.ini}</Pill>
              : <span title="Conta só o horário comercial" className={cn("rounded-md px-2.5 py-1 text-sm font-bold tabular-nums", late ? "animate-pulse bg-red-600 text-white" : "bg-amber-100 text-amber-900")}>Aguardando retorno · {dur(c.espera)}</span>}
            {!ok && c.group !== "100k+" && <Button size="sm" className="h-8" onClick={() => navigator.clipboard.writeText(msgT(c.name, c.fora || c.naoComecou)).then(() => toast.success("Mensagem copiada. Cole no WhatsApp do lead."), () => toast.error("Não consegui copiar."))}>Copiar 1ª mensagem</Button>}
            <Button size="sm" variant="outline" className="h-8" onClick={() => abrirFicha({ id: c.leadId, name: c.name })}>Abrir ficha e conversa</Button>
          </div>
        </div>;
      })}
  </Box>;
}

/** Quantos leads o Henrique chamou e quantas mensagens mandou, só com leads. Cada dia abre a lista e as mensagens. */
function AtividadeHenrique({ d }: { d: SdrData }) {
  const a = d.metrics.activity || [];
  const [dia, setDia] = useState<string | null>(null);
  const abrirFicha = useFicha();
  const hoje = a[a.length - 1];
  const media = a.length > 1 ? Math.round(a.slice(0, -1).reduce((s, x) => s + x.leadsMessaged, 0) / (a.length - 1)) : 0;
  const diaSem = (day: string) => ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"][new Date(`${day}T12:00:00Z`).getUTCDay()];
  const conv = new Map((d.conversations || []).map((c) => [c.leadId, c]));
  const sel = a.find((x) => x.day === dia);
  const unl = d.unlinked?.day === dia ? d.unlinked.items : [];
  return <Box title="Henrique no WhatsApp" sub="Só conversas com leads do CRM · clique num dia para ver quem ele chamou e as mensagens">
    {hoje ? <>
      <div className="grid gap-3 p-4 [grid-template-columns:repeat(auto-fit,minmax(140px,1fr))]">
        <Kpi title="Leads chamados hoje" value={String(hoje.leadsMessaged)} sub={`média dos 6 dias antes: ${media}`} tone={hoje.leadsMessaged >= media ? "text-emerald-700" : "text-amber-700"} />
        <Kpi title="Primeiro contato hoje" value={String(hoje.newLeads)} sub="leads chamados pela 1ª vez" />
        <Kpi title="Mensagens enviadas" value={String(hoje.sent)} sub={hoje.leadsMessaged ? `${Math.round(hoje.sent / hoje.leadsMessaged)} por lead` : "—"} />
        <Kpi title="Leads que responderam" value={String(hoje.leadsReplied)} sub={`${hoje.received} mensagens recebidas`} />
      </div>
      {(d.unlinked?.items?.length || 0) > 0 && <p className="mx-4 mb-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">Hoje houve também <b>{d.unlinked.items.length} conversas que o DataCrazy não ligou a nenhum lead</b> (normalmente o telefone está diferente do cadastro). Elas não entram nas contas; abra o dia de hoje para ver os nomes e corrigir o cadastro.</p>}
      <div className="overflow-x-auto border-t border-slate-100"><table className="w-full text-sm"><thead><tr><th className={th}>Dia</th><th className={cn(th, "text-right")}>Leads chamados</th><th className={cn(th, "text-right")}>1º contato</th><th className={cn(th, "text-right")}>Mensagens</th><th className={cn(th, "text-right")}>Responderam</th><th className={th}></th></tr></thead>
        <tbody>{[...a].reverse().map((x) => <tr key={x.day} onClick={() => setDia(dia === x.day ? null : x.day)} className={cn("cursor-pointer hover:bg-slate-50", dia === x.day && "bg-blue-50/60")}>
          <td className={td}>{diaSem(x.day)} {x.day.slice(8)}/{x.day.slice(5, 7)}</td>
          <td className={cn(td, "text-right font-semibold tabular-nums")}>{x.leadsMessaged}</td><td className={cn(td, "text-right tabular-nums")}>{x.newLeads}</td>
          <td className={cn(td, "text-right tabular-nums")}>{x.sent}</td><td className={cn(td, "text-right tabular-nums")}>{x.leadsReplied}</td>
          <td className={cn(td, "text-right")}><ChevronDown className={cn("inline h-4 w-4 text-slate-400 transition", dia === x.day && "rotate-180")} /></td></tr>)}</tbody></table></div>
      {sel && <div className="border-t border-slate-100 p-4">
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Leads chamados em {diaSem(sel.day)} {sel.day.slice(8)}/{sel.day.slice(5, 7)} ({sel.leadIds.length})</p>
        <div className="grid gap-1.5 [grid-template-columns:repeat(auto-fill,minmax(230px,1fr))]">{sel.leadIds.map((id) => { const c = conv.get(id); return <button key={id} type="button" onClick={() => abrirFicha({ id, name: c?.name || "Lead" })} className="flex items-center justify-between gap-2 rounded-md border border-slate-200 px-2.5 py-1.5 text-left text-sm hover:border-blue-300 hover:bg-blue-50/40">
          <span className="min-w-0"><b className="block truncate">{c?.name || "Lead"}</b><span className="text-xs text-slate-500">{c ? `${c.stage} · ${c.lastFrom === "lead" ? "esperando a gente" : "última msg nossa"}` : ""}</span></span><span className="text-xs font-semibold text-blue-700">mensagens</span></button>; })}</div>
        {unl.length > 0 && <><p className="mb-2 mt-4 text-xs font-semibold uppercase tracking-wide text-amber-800">Conversas sem lead no CRM ({unl.length})</p>
          <div className="grid gap-1.5 [grid-template-columns:repeat(auto-fill,minmax(230px,1fr))]">{unl.map((u) => <div key={u.convId} className="rounded-md border border-amber-200 bg-amber-50/50 px-2.5 py-1.5 text-sm"><b className="block truncate">{u.name}</b><span className="text-xs text-slate-500">{u.phone} · {hhmm(u.lastAt)}</span></div>)}</div></>}
      </div>}
    </> : <p className="p-4 text-sm text-slate-500">Sem mensagens registradas.</p>}
  </Box>;
}

/** Reuniões, propostas e fechamentos de hoje: o caminho do closer, que não passa pela lista do SDR. */
function CloserHoje({ d, inFila }: { d: SdrData; inFila: Set<string> }) {
  const v = d.closer || [];
  const won = v.filter((x) => x.won);
  return <Box title="Reuniões e fechamentos de hoje" sub="Quem andou no funil do closer hoje (Reunião agendada, Proposta enviada, Fechado, No-show)"
    right={v.length ? <Pill className="bg-emerald-100 text-emerald-800">{won.length} fechamento(s){won.length ? ` · ${brl(won.reduce((s, x) => s + (x.value || 0), 0))}` : ""}</Pill> : undefined}>
    {v.length ? <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr><th className={th}>Hora</th><th className={th}>Lead</th><th className={th}>Etapa</th><th className={th}>Origem</th><th className={th}>Lead entrou</th><th className={th}>Na lista do SDR?</th><th className={cn(th, "text-right")}>Valor</th></tr></thead>
      <tbody>{v.map((x, i) => <tr key={`${x.leadId}-${x.at}-${i}`}><td className={cn(td, "tabular-nums")}>{hhmm(x.at)}</td><td className={cn(td, "font-semibold")}>{x.name}</td>
        <td className={td}><span className="text-slate-400">{x.from || "—"}</span> → <b className={x.won ? "text-emerald-700" : undefined}>{x.to}</b></td>
        <td className={cn(td, "max-w-[16rem] truncate text-xs text-slate-600")} title={x.campaign || ""}>{x.ad || x.campaign || "sem campanha"}</td>
        <td className={cn(td, "tabular-nums")}>{x.createdAt ? ddmmhh(x.createdAt).slice(0, 5) : "—"}</td>
        <td className={td}>{inFila.has(x.leadId) ? <Pill className="bg-blue-50 text-blue-700">sim</Pill> : <Pill className="border border-slate-200 bg-slate-100 text-slate-500">não</Pill>}</td>
        <td className={cn(td, "text-right tabular-nums")}>{x.value ? brl(x.value) : "—"}</td></tr>)}</tbody></table></div>
      : <p className="p-4 text-sm text-slate-500">Nenhuma reunião ou fechamento registrado hoje no CRM.</p>}
  </Box>;
}

/** Leads que a rotina tirou da lista ("NÃO LIGAR"), com o motivo, a visão da IA e o botão para devolver. */
function Retirados({ d, inFila }: { d: SdrData; inFila: Set<string> }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  const [aberto, setAberto] = useState<string | null>(null);
  const v = (d.activities?.retirados || []).filter((a) => a.leadId);
  async function devolver(leadId: string, nome: string) {
    setBusy(leadId);
    try { await apiPost("/api/comercial/sdr/devolver", { leadId }); toast.success(`${nome} voltou para a lista de hoje.`); qc.invalidateQueries({ queryKey: ["comercial-sdr"] }); }
    catch (e) { toast.error((e as Error).message); } finally { setBusy(null); }
  }
  return <Box title="Retirados pela rotina" sub="A rotina tirou estes leads da lista de hoje. Confira o motivo com a visão da IA e devolva se estiver errado."
    right={v.length ? <Pill className="bg-amber-50 text-amber-800">{v.length} retirado(s)</Pill> : undefined}>
    {v.length ? v.map((a) => {
      const crm = d.closer.find((x) => x.leadId === a.leadId);
      const motivo = a.title.replace(/^\s*n[aã]o\s+(ligar|responder)\s*[—–-]?\s*/i, "").replace(/\s*\([^)]*\)\s*$/, "");
      const open = aberto === a.leadId;
      return <div key={a.id} className="border-b border-slate-100 last:border-0">
        <button type="button" onClick={() => setAberto(open ? null : a.leadId)} aria-expanded={open} className="flex w-full flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-left text-sm hover:bg-slate-50">
          <span className="min-w-0"><b>{a.leadName}</b> <span className="text-xs text-slate-500">· {motivo || "sem motivo escrito"}</span></span>
          <span className="flex items-center gap-2">{crm && <Pill className={crm.won ? "bg-emerald-600 text-white" : "bg-emerald-100 text-emerald-800"}>{crm.won ? "Fechou hoje" : crm.to}</Pill>}
            {inFila.has(a.leadId!) && <Pill className="bg-blue-50 text-blue-700">Devolvido à lista</Pill>}<ChevronDown className={cn("h-4 w-4 text-slate-400 transition", open && "rotate-180")} /></span>
        </button>
        {open && <div className="flex flex-col gap-2 px-4 pb-3">
          {a.description && <p className="text-xs text-slate-600"><b>Motivo da rotina:</b> {a.description}</p>}
          <VisaoIA c={d.context?.[a.leadId!]} />
          {!inFila.has(a.leadId!) && <Button size="sm" className="h-8 self-start" disabled={busy === a.leadId} onClick={() => devolver(a.leadId!, a.leadName)}>Devolver à lista de hoje</Button>}
        </div>}
      </div>;
    }) : <p className="p-4 text-sm text-slate-500">A rotina não retirou ninguém hoje.</p>}
  </Box>;
}

function corPill(r: Row) {
  if (r.corSt === "aplicada") return <Pill className="bg-emerald-100 text-emerald-800">Correção aplicada</Pill>;
  if (r.corSt === "fila") return <Pill className="bg-blue-50 text-blue-700">Correção na fila</Pill>;
  if (r.corSt === "simulada") return <Pill className="bg-violet-50 text-violet-700">Proposta da IA pronta</Pill>;
  return null;
}
function LeadRow({ r, pos, open, toggle, onResult, onCorrect }: { r: Row; pos: number; open: boolean; toggle: () => void; onResult: (r: Row, st: string, reason?: string) => void; onCorrect: (r: Row, t: string, agora: boolean) => void }) {
  const abrirFicha = useFicha();
  const [text, setText] = useState(r.cor);
  const [perda, setPerda] = useState(false);
  const [motivo, setMotivo] = useState(LOSS[0]);
  useEffect(() => setText(r.cor), [r.cor]);
  const done = DONE.includes(r.st);
  return <div className="border-b border-slate-100 last:border-0">
    <button type="button" onClick={toggle} aria-expanded={open}
      className="grid w-full grid-cols-[24px_minmax(0,1fr)_auto] items-center gap-3 px-4 py-2.5 text-left hover:bg-slate-50 md:grid-cols-[28px_minmax(0,1.6fr)_minmax(0,0.9fr)_minmax(0,1.1fr)_130px]">
      <span className="font-extrabold tabular-nums text-slate-400">{pos}</span>
      <span className="min-w-0"><b className={cn("block truncate text-sm", done && "text-slate-400 line-through")}>{r.n} <BadgeLigacao leadId={r.id} className="ml-1 align-middle" /></b><span className="block truncate text-xs text-slate-500">{r.fat} · {r.g}</span></span>
      <span className="col-span-2 col-start-2 flex items-center gap-1.5 text-xs font-bold md:col-span-1 md:col-start-auto">{r.de !== r.para ? <><span className="font-semibold text-slate-400">{r.de}</span>→ <span>{r.para}</span></> : r.para}</span>
      <span className="col-span-2 col-start-2 flex flex-wrap gap-1 md:col-span-1 md:col-start-auto">
        {r.c2?.lastFrom === "lead" && r.c2.waitingSince ? <Pill className="bg-red-600 text-white">Esperando há {since(r.c2.waitingSince)}</Pill>
          : r.call?.done && r.st === "aligar" ? <Pill className="bg-amber-100 text-amber-800">Ligou · falta resultado</Pill>
          : r.ap && !r.ap.done && !r.ap.missing ? <Pill className="bg-violet-100 text-violet-800">Revisar e aprovar</Pill> : null}
        {r.c2?.ctx && <Pill className={r.c2.ctx.temperatura === "quente" ? "bg-orange-100 text-orange-800" : r.c2.ctx.temperatura === "morna" ? "bg-amber-50 text-amber-800" : "bg-sky-50 text-sky-700"}>{r.c2.ctx.temperatura}</Pill>}</span>
      <span className="col-start-3 row-start-1 flex items-center gap-1.5 justify-self-end md:col-start-auto md:row-start-auto" title={r.fromCrm ? "Situação lida do CRM" : "Marcado pelo Henrique no painel"}><Pill className={ST[r.st]?.[1]}>{ST[r.st]?.[0] || r.st}{r.fromCrm && " · CRM"}</Pill></span>
    </button>
    {open && <div className="flex flex-col gap-3 px-4 pb-4 md:pl-14">
      <div className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50 p-3 text-[13px]">
        <div className="flex flex-wrap gap-1">{r.ap?.done && <Pill className="bg-emerald-100 text-emerald-800">Aprovado</Pill>}{r.move && !r.moved && <Pill className="bg-violet-50 text-violet-700">Prévia: {r.move.to}</Pill>}{r.call?.done && <Pill className="bg-emerald-100 text-emerald-800">{r.call.completedAt ? `Ligou ${hhmm(r.call.completedAt)}` : "Ligou"}</Pill>}{r.tags.slice(0, 4).map((t) => <Pill key={t} className="bg-white text-slate-600">{t}</Pill>)}{corPill(r)}</div>
        {r.c2?.ctx ? <><p><b>Situação:</b> {r.c2.ctx.situacao || r.c2.ctx.cenario}</p>{r.c2.ctx.abordagem && <p className="rounded-md bg-emerald-50 px-2.5 py-1.5 text-emerald-900"><b>Como abrir:</b> {r.c2.ctx.abordagem}</p>}</> : <p className="text-slate-500">Primeiro contato: ainda sem conversa lida.</p>}
        <p className="text-xs text-slate-500">{r.c} · {TOQUE[r.para] || TOQUE[r.de] || r.q}</p>
      </div>
      {r.ap ? <AprovarBox r={r} /> : <div className="rounded-lg border border-slate-200 bg-white p-3 text-[13px] text-slate-600">A IA ainda não sugeriu nada para este lead. Abra a ficha para ver a conversa e responder.</div>}
      <div className="flex flex-wrap items-center gap-3">
        <Button size="sm" className="h-9" onClick={() => abrirFicha({ id: r.id, name: r.n })}>Abrir ficha e conversa</Button>
        <a href={r.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-blue-700">DataCrazy <ExternalLink className="h-3 w-3" /></a>
      </div>
      <details className="group rounded-lg border border-slate-200 bg-white">
        <summary className="cursor-pointer select-none px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">Ver detalhes (visão da IA, o que mudou, correções e resultado da ligação)</summary>
        <div className="grid gap-4 p-3 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
      <div className="flex min-w-0 flex-col gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
        <VisaoIA c={r.c2} />
        <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">O que mudou hoje</h4>
        <dl className="grid grid-cols-[110px_minmax(0,1fr)] gap-x-3 gap-y-1 text-[13px]">
          <dt className="font-semibold text-slate-500">Etapa</dt><dd>{r.moved
            ? <><span className="text-red-700 line-through">{r.de}</span> → <b>{r.move ? r.para : r.para}</b> <span className="text-xs text-slate-500">(movido no CRM hoje)</span></>
            : r.move ? <><span>{r.para}</span> <span className="text-xs text-violet-700">· prévia: deve ir para <b>{r.move.to}</b>. Nada foi mudado; quem muda a etapa no CRM é a rotina das 09:45 e das 16:05 (vence a etapa e o lead não respondeu, passa para a próxima).</span></>
            : <span>{r.para} <span className="text-xs text-slate-500">(sem mudança hoje)</span></span>}</dd>
          <dt className="font-semibold text-slate-500">Tags</dt><dd>{r.tags.map((t) => <span key={t} className="mr-1">{t}</span>)}{r.prop?.tags.map((t) => <span key={`p-${t}`} className="mr-1 font-bold text-emerald-700">+{t}</span>)}{!r.tags.length && !r.prop?.tags.length && <span className="text-slate-500">nenhuma</span>}</dd>
          <dt className="font-semibold text-slate-500">Prioridade</dt><dd>{r.q}</dd>
          <dt className="font-semibold text-slate-500">Origem</dt><dd>{r.ad} · {r.g}</dd>
          <dt className="font-semibold text-slate-500">Toque da etapa</dt><dd>{TOQUE[r.para] || "—"}</dd>
          {r.reason && <><dt className="font-semibold text-slate-500">Motivo da perda</dt><dd>{r.reason}</dd></>}
        </dl>
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Cenário [AUTO]</p>
        <div className="rounded-md border border-slate-200 border-l-[3px] border-l-blue-700 bg-white px-2.5 py-2 text-[13px]">{r.prop?.cenario || <span className="text-slate-500">Sem cenário novo hoje. Escreva uma correção ao lado e a IA monta o cenário na próxima rodada.</span>}</div>
        <p className="text-xs text-slate-500">O texto do Henrique no card nunca é sobrescrito.</p>
      </div>
      <div className="flex min-w-0 flex-col gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
        {r.pergunta && <div className="rounded-md border border-amber-200 bg-amber-50 px-2.5 py-2 text-[13px]"><b className="text-amber-800">Pergunta do Claude:</b> {r.pergunta.title.replace(/^\s*responder\s*:\s*/i, "").replace(/\s*\([^)]*\)\s*$/, "")}<div className="text-xs text-slate-600">{r.pergunta.description}</div><div className="mt-1 text-[11px] text-slate-500">Responda no campo abaixo: a IA aplica no card.</div></div>}
        <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Resultado da ligação</h4>
        <div className="flex flex-wrap gap-1.5">{[["naoatendeu", "Não atendeu"], ["atendeu", "Atendeu"], ["reuniao", "Agendou reunião"]].map(([k, t]) =>
          <Button key={k} size="sm" variant="outline" className={cn("h-8", r.st === k && "border-blue-700 bg-blue-50 text-blue-800")} onClick={() => { setPerda(false); onResult(r, k); }}>{t}</Button>)}
          <Button size="sm" variant="outline" className={cn("h-8", (r.st === "perdido" || perda) && "border-blue-700 bg-blue-50 text-blue-800")} onClick={() => setPerda(true)}>Perdido</Button></div>
        {perda && <div className="flex flex-wrap items-end gap-2"><label className="flex flex-col gap-1 text-xs font-semibold text-slate-600" htmlFor={`motivo-${r.id}`}>Motivo da perda
          <select id={`motivo-${r.id}`} value={motivo} onChange={(e) => setMotivo(e.target.value)} className="rounded-md border border-slate-200 bg-white px-2 py-1.5 text-sm">{LOSS.map((m) => <option key={m}>{m}</option>)}</select></label>
          <Button size="sm" className="h-8" onClick={() => { setPerda(false); onResult(r, "perdido", motivo); }}>Confirmar perda</Button></div>}
        <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600" htmlFor={`cor-${r.id}`}>Correção ou contexto para o Claude
          <textarea id={`cor-${r.id}`} value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} placeholder="Ex.: ela já vende na Shopee também; quer falar só depois do dia 10."
            className="min-h-[72px] resize-y rounded-md border border-slate-200 bg-white p-2 text-sm font-normal text-slate-900" /></label>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" className="h-8" onClick={() => onCorrect(r, text, false)}>Salvar para a próxima rodada</Button>
          <Button size="sm" variant="outline" className="h-8" onClick={() => onCorrect(r, text, true)}>Aplicar agora</Button>
          {corPill(r)}
        </div>
        {r.corErr && <p className="text-xs text-red-700">{r.corErr}</p>}
        {r.prop && <PropostaBox p={r.prop} leadId={r.id} status={r.corSt} />}
      </div>
        </div>
      </details>
    </div>}
  </div>;
}

/** Visão do lead montada pela IA a partir da conversa, das notas e do formulário. */
function VisaoIA({ c }: { c?: Ctx }) {
  if (!c) return <p className="text-xs text-slate-500">A IA ainda não leu este lead. O monitor lê a cada 10 minutos.</p>;
  const x = c.ctx;
  return <div className="rounded-md border border-sky-200 bg-sky-50/60 p-2.5 text-[13px]">
    <div className="mb-1 flex flex-wrap items-center justify-between gap-2"><p className="text-xs font-semibold uppercase tracking-wide text-sky-800">Visão da IA</p>
      <span className="text-xs text-slate-500">{c.lastAt ? `última msg ${c.lastFrom === "lead" ? "do lead" : "nossa"} há ${since(c.lastAt)}` : "sem conversa"}{c.ctxAt ? ` · lida às ${hhmm(c.ctxAt)}` : ""}</span></div>
    {x ? <>
      <p>{x.cenario}</p>
      <p className="mt-1 text-slate-600"><b>Agora:</b> {x.situacao}</p>
      {x.sinais.length > 0 && <div className="mt-1.5 space-y-1">{x.sinais.map((g, i) => <div key={i} className="rounded border border-sky-100 bg-white px-2 py-1 text-xs"><b>{g.sinal}</b><span className="text-slate-500"> · "{g.evidencia}"</span></div>)}</div>}
      <p className="mt-1.5"><b>Como abrir a ligação:</b> {x.abordagem}</p>
      {x.mensagem && <div className="mt-1.5 rounded border border-sky-100 bg-white p-2 text-xs"><div className="mb-1 flex items-center justify-between gap-2"><b className="text-sky-800">Mensagem sugerida para o WhatsApp</b>
        <button type="button" className="rounded border border-slate-200 px-2 py-0.5 text-[11px] font-semibold hover:bg-slate-50" onClick={async () => { try { await navigator.clipboard.writeText(x.mensagem!); toast.success("Mensagem copiada."); } catch { toast.error("Não deu para copiar; selecione o texto."); } }}>Copiar</button></div>
        <p className="whitespace-pre-wrap text-slate-700">{x.mensagem}</p><p className="mt-1 text-[11px] text-slate-400">Troque [nome] pelo nome do lead antes de enviar.</p></div>}
      {x.trava && x.trava.tipo !== "Nenhuma" && <div className="mt-1.5 rounded border border-amber-200 bg-amber-50 px-2 py-1.5 text-xs"><b className="text-amber-800">Travou: {x.trava.tipo}.</b> {x.trava.onde} <span className="text-slate-600">O que fazer: {x.trava.fazer}</span></div>}
    </> : <p className="text-slate-500">{c.ctxError || "Ainda sem visão: aparece na próxima leitura."}</p>}
    {c.waitingAudio && <p className="mt-1 text-xs text-sky-800">Ouvindo os áudios da conversa antes de montar a visão…</p>}
    {c.audios > 0 && !c.waitingAudio && <p className="mt-1 text-xs text-amber-800">{c.audios} áudio(s) na conversa ainda sem transcrição (entram na próxima leitura depois de transcritos).</p>}
  </div>;
}

/** Proposta que a IA montou a partir da correção (modo simulação: ainda não gravada no DataCrazy). */
/** O que vai mudar no card deste lead hoje. O Henrique só revisa e aprova (ou faz o que falta antes). */
function AprovarBox({ r }: { r: Row }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [manual, setManual] = useState(false), [para, setPara] = useState("D1"), [motivo, setMotivo] = useState(LOSS[0]);
  const [obs, setObs] = useState(""), [obsOpen, setObsOpen] = useState(false);
  const a = r.ap!;
  const nada = !a.to && !a.tags.length && !a.note;
  const refresh = () => qc.invalidateQueries({ queryKey: ["comercial-sdr"] });
  async function aprovar() {
    setBusy(true);
    marcarAprovado(qc, [r.id]); // some da lista já; o CRM confirma em segundo plano
    try {
      const out: { results: { status: string; error?: string }[] } = await apiPost("/api/comercial/sdr/aprovar", { items: [{ leadId: r.id, to: a.to }] });
      const x = out.results[0];
      if (x?.status === "erro") { toast.error(x.error || "Não foi possível aprovar."); refresh(); } else toast.success(`${r.n}: aprovado${x?.status === "simulado" ? " (simulação: a gravação no CRM está desligada)" : ""}.`);
    } catch (e) { toast.error((e as Error).message); refresh(); } finally { setBusy(false); }
  }
  async function moverManual() {
    setBusy(true);
    try { await apiPost(`/api/comercial/sdr/lead/${r.id}/mover`, { to: para, reason: para === "Perdido" ? motivo : undefined }); toast.success(`${r.n}: pedido para ir a ${para}.`); setManual(false); refresh(); }
    catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }
  async function observar() {
    if (!obs.trim()) return;
    setBusy(true);
    try { await apiPost(`/api/comercial/sdr/lead/${r.id}/nota`, { text: obs.trim() }); toast.success("Observação salva no card do lead."); setObs(""); setObsOpen(false); refresh(); }
    catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }
  const muda = !!a.to && a.to !== a.from;
  return <div className={cn("rounded-lg border-2 p-3 text-[13px]", a.done ? "border-emerald-300 bg-emerald-50" : a.missing ? "border-amber-300 bg-amber-50" : "border-violet-300 bg-white")}>
    <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">{a.done === "parcial" ? "Aprovado em parte (a etapa mudou; veja Gravações no CRM)" : a.done ? "Aprovado hoje" : "O que a IA sugere para este lead"}</p>
    {a.missing ? <p className="font-semibold text-amber-800">Falta antes: {a.missing}</p> : nada ? <p className="text-slate-500">Nada muda no card hoje.</p> : <>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="rounded-md bg-slate-100 px-2.5 py-1 font-semibold text-slate-700"><span className="mr-1 text-[11px] font-medium text-slate-500">Está em</span>{a.from}</span>
        <span className="text-lg text-slate-400" aria-hidden>→</span>
        <span className={cn("rounded-md px-2.5 py-1 font-bold", muda ? "bg-violet-600 text-white" : "bg-slate-100 text-slate-700")}><span className="mr-1 text-[11px] font-medium opacity-80">{muda ? "Vai para" : "Fica em"}</span>{muda ? a.to : a.from}</span>
      </div>
      {a.why && <p className="mt-2 rounded-md bg-violet-50 px-2.5 py-1.5 text-slate-800"><b>Por quê:</b> {a.why}</p>}
      {(a.tags.length > 0 || a.note) && <ul className="mt-2 space-y-0.5 text-slate-700">
        {a.tags.length > 0 && <li><b>Tag que será colocada:</b> {a.tags.map((t) => <span key={t} className="ml-1 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-800">{t}</span>)}</li>}
        {a.note && <li><b>Nota que será escrita no card:</b> {a.note}</li>}
      </ul>}
      {!a.done && <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button size="sm" className="h-9 bg-emerald-600 px-4 hover:bg-emerald-700" disabled={busy} onClick={aprovar}>Aprovar{muda ? ` e mover para ${a.to}` : ""}</Button>
        <Button size="sm" variant="outline" className="h-9" disabled={busy} onClick={() => { setObsOpen((v) => !v); setManual(false); }}>Escrever observação</Button>
        <Button size="sm" variant="outline" className="h-9" disabled={busy} onClick={() => { setManual((v) => !v); setObsOpen(false); }}>Mover para outra etapa</Button>
      </div>}
      {obsOpen && <div className="mt-2 flex flex-col gap-1.5"><textarea value={obs} onChange={(e) => setObs(e.target.value)} maxLength={500} placeholder="Ex.: ela pediu para ligar só depois do dia 10." className="min-h-[64px] rounded-md border border-slate-200 bg-white p-2 text-sm" /><Button size="sm" className="h-8 w-fit" disabled={busy || !obs.trim()} onClick={observar}>Salvar observação</Button></div>}
      {manual && <div className="mt-2 flex flex-wrap items-center gap-2"><select aria-label="Mover para" value={para} onChange={(e) => setPara(e.target.value)} className="rounded-md border border-slate-200 bg-white px-2 py-1.5 text-sm">{["D1", "D2", "D3", "D4", "D5", "D6", "D7", "Reunião agendada", "Perdido"].filter((m) => m !== a.from).map((m) => <option key={m}>{m}</option>)}</select>
        {para === "Perdido" && <select aria-label="Motivo da perda" value={motivo} onChange={(e) => setMotivo(e.target.value)} className="rounded-md border border-slate-200 bg-white px-2 py-1.5 text-sm">{LOSS.map((m) => <option key={m}>{m}</option>)}</select>}
        <Button size="sm" className="h-8" disabled={busy} onClick={moverManual}>Mover</Button></div>}
    </>}
  </div>;
}

function PropostaBox({ p, leadId, status }: { p: Proposal; leadId?: string; status?: string }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const aplicada = status === "aplicada";
  const bloqueio = p.confianca === "baixa" ? "Confiança baixa: a IA não grava no CRM." : p.lixo ? "Marcada como lixo: use o botão de lixo." : "";
  async function aplicar() {
    setBusy(true);
    try { await apiPost("/api/comercial/sdr/crm/aplicar", { leadId }); toast.success("Enviado ao CRM: a nota entra no lead em instantes."); qc.invalidateQueries({ queryKey: ["comercial-sdr"] }); }
    catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }
  return <div className="rounded-md border border-violet-200 bg-violet-50/60 p-2.5 text-[13px]">
    <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-violet-700">{aplicada ? "Proposta da IA · aplicada no CRM como nota" : "Proposta da IA · nada vai ao CRM até você clicar em Aplicar"}</p>
    <p>{p.cenario}</p>
    <dl className="mt-1.5 grid grid-cols-[90px_minmax(0,1fr)] gap-x-2 gap-y-0.5 text-xs">
      <dt className="text-slate-500">Etapa</dt><dd>{p.etapa === "manter" ? "manter como está" : p.etapa}{p.lixo && " · é lixo"}</dd>
      {p.tags.length > 0 && <><dt className="text-slate-500">Tags</dt><dd>{p.tags.join(" · ")}</dd></>}
      {p.proxima_acao && <><dt className="text-slate-500">Próxima ação</dt><dd>{p.proxima_acao}{p.proxima_data && ` · ${p.proxima_data}`}</dd></>}
      <dt className="text-slate-500">Confiança</dt><dd>{p.confianca}</dd>
    </dl>
    {leadId && !aplicada && <div className="mt-2 flex flex-wrap items-center gap-2">
      <Button size="sm" className="h-8" disabled={busy || !!bloqueio} onClick={aplicar}>Aplicar no CRM</Button>
      <span className="text-xs text-slate-500">{bloqueio || "Texto escrito pela IA: leia antes. Grava o cenário e a próxima ação como nota no lead; etapa e etiquetas você muda no DataCrazy."}</span>
    </div>}
  </div>;
}

type CrmWrite = { stage?: { from: string; to: string | null; toId: string | null } | null; id: string; at: string; by: string; leadId: string; kind: "resultado" | "proposta" | "desfazer" | "aprovacao"; status: "gravado" | "simulado" | "erro" | "desfeito" | "pedido" | "parcial"; mode: "real" | "simulado"; note?: string; activityId?: string | null; error?: string; undoOf?: string };
const WST: Record<CrmWrite["status"], [string, string]> = {
  pedido: ["Na fila", "bg-blue-50 text-blue-700"], gravado: ["Gravado no CRM", "bg-emerald-100 text-emerald-800"],
  simulado: ["Simulado (gravação desligada)", "bg-slate-100 text-slate-600"], erro: ["Erro", "bg-rose-100 text-rose-700"], desfeito: ["Desfeito", "bg-amber-100 text-amber-800"], parcial: ["Em parte", "bg-amber-100 text-amber-800"],
};
function GravacoesCrm({ d, names }: { d: SdrData; names: Map<string, string> }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  const hoje = (d.crmWrites || []).filter((w) => w.at.slice(0, 10) >= new Date(Date.now() - 86_400_000).toISOString().slice(0, 10));
  async function desfazer(id: string) {
    setBusy(id);
    try { await apiPost(`/api/comercial/sdr/crm/desfazer/${id}`); toast.success("Desfazendo: o texto da atividade volta ao que era."); qc.invalidateQueries({ queryKey: ["comercial-sdr"] }); }
    catch (e) { toast.error((e as Error).message); } finally { setBusy(null); }
  }
  return <Box title="Gravações no CRM" sub="O que o painel anotou no DataCrazy depois de um clique seu. A atividade você conclui no DataCrazy (a API dele não deixa concluir).">
    {hoje.length ? hoje.map((w) => <div key={w.id} className="grid gap-1 border-b border-slate-100 px-4 py-2.5 text-[13px] last:border-0 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
      <div className="min-w-0">
        <p className="font-medium">{names.get(w.leadId) || (w.kind === "desfazer" ? "Desfazer" : "Lead")} · <span className="text-slate-500">{w.kind === "resultado" ? "resultado da ligação" : w.kind === "proposta" ? "proposta da IA" : w.kind === "aprovacao" ? `aprovação${w.stage?.to ? ` · ${w.stage.from} → ${w.stage.to}` : ""}` : "desfazer"}{w.activityId ? " · nota + atividade" : w.kind !== "desfazer" ? " · nota" : ""}</span></p>
        {w.note && <p className="truncate text-xs text-slate-500" title={w.note}>{w.note}</p>}
        {w.error && <p className="text-xs text-rose-700">{w.error}</p>}
      </div>
      <div className="flex items-center gap-2">
        <Pill className={WST[w.status][1]}>{WST[w.status][0]}</Pill>
        {d.isAdmin && (w.status === "gravado" || w.status === "parcial") && w.mode === "real" && (w.activityId || w.stage?.toId) && w.kind !== "desfazer" && <Button size="sm" variant="outline" className="h-7" disabled={busy === w.id} onClick={() => desfazer(w.id)}>Desfazer</Button>}
      </div>
    </div>) : <p className="p-4 text-sm text-slate-500">Nada gravado hoje.</p>}
  </Box>;
}

/* ---------- Automações ---------- */
function AutomacoesTab({ d }: { d: SdrData }) {
  const qc = useQueryClient();
  const [per, setPer] = useState<"hoje" | "7d" | "mes" | "custom">("7d");
  const hojeBr = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
  const [de, setDe] = useState(hojeBr.slice(0, 8) + "01"), [ate, setAte] = useState(hojeBr);
  const [fluxo, setFluxo] = useState(false);
  const range = per === "hoje" ? [hojeBr, hojeBr] : per === "mes" ? [hojeBr.slice(0, 8) + "01", hojeBr] : per === "7d" ? [new Date(Date.now() - 3 * 3600_000 - 6 * 86_400_000).toISOString().slice(0, 10), hojeBr] : [de, ate];
  const pq = useQuery<PeriodData>({ queryKey: ["comercial-sdr-periodo", range[0], range[1]], queryFn: () => apiRequest(`/api/comercial/sdr/periodo?from=${range[0]}&to=${range[1]}`, { noCache: true }) as Promise<PeriodData>, enabled: range[0] <= range[1], retry: false, refetchOnWindowFocus: false, refetchInterval: 60_000 });
  const pm = pq.data, cfg = d.config;
  const v = pm?.funnel || [], sp = pm?.speed, pr = pm?.period;
  const fn = v.map((x, i) => ({ label: x.label, count: x.count, note: i && v[i - 1].count ? `${Math.round((x.count / v[i - 1].count) * 100)}% da anterior` : "" }));
  const periodoTxt = pr ? `de ${ddmm(pr.from)} a ${ddmm(pr.to)} (${pr.days} ${pr.days === 1 ? "dia" : "dias"})` : "…";
  const horarios = String(cfg.rot).split(" · ");
  return <div className="space-y-4">
    <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white/95 px-3 py-2 shadow-sm backdrop-blur">
      <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Período de toda a aba</span>
      {([["hoje", "Hoje"], ["7d", "Últimos 7 dias"], ["mes", "Mês até hoje"], ["custom", "Personalizado"]] as const).map(([k, t]) => <Chip key={k} on={per === k} onClick={() => setPer(k)}>{t}</Chip>)}
      {per === "custom" && <span className="flex items-center gap-1.5 text-sm"><input type="date" aria-label="De" value={de} max={ate} onChange={(e) => setDe(e.target.value)} className="rounded-md border border-slate-200 px-2 py-1" /> a <input type="date" aria-label="Até" value={ate} min={de} max={hojeBr} onChange={(e) => setAte(e.target.value)} className="rounded-md border border-slate-200 px-2 py-1" /></span>}
      <span className="text-sm font-semibold text-slate-700">{periodoTxt}</span>
      {pq.isFetching && <Loader2 className="h-4 w-4 animate-spin text-slate-400" />}
      {pq.isError && <span className="text-sm text-red-600">{(pq.error as Error).message}</span>}
    </div>
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <Box title="Funil" sub={`Leads que entraram ${periodoTxt} e até onde cada um chegou, em qualquer data. Vendas de leads de outros períodos que fecharam agora ficam em Custos › Vendas do mês por origem.`}>
        <div className="space-y-2 p-4"><Bars rows={fn} color={(i) => (i === 5 ? "#16a34a" : i === 4 ? "#7c3aed" : "#0840A5")} />
          {v.filter((x) => x.detail).map((x) => <p key={x.label} className="rounded-md bg-slate-50 px-2.5 py-1.5 text-xs text-slate-600"><b>{x.label}:</b> {x.detail}</p>)}
          {pr && pr.from.slice(0, 7) !== pr.to.slice(0, 7) && <p className="text-xs text-amber-700">Atenção: o período pega mais de um mês ({MESES[Number(pr.from.slice(5, 7)) - 1]} e {MESES[Number(pr.to.slice(5, 7)) - 1]}). Por isso pode mostrar mais leads e vendas que o mês até hoje.</p>}
          <p className="pt-1 text-xs text-slate-500">"Ligação atendida" vem do resultado que o Henrique marca na Lista do dia.</p></div>
      </Box>
      <Box title="Velocidade do 1º contato" sub={`Leads que entraram ${periodoTxt} · ${sp?.base ?? 0} com mensagem nossa`}>
        {!sp ? <p className="p-4 text-sm text-slate-500">Calculando…</p> : <div className="grid gap-4 p-4">
          <div><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Mediana no expediente ({cfg.ini}–{cfg.fim})</p><p className={cn("text-2xl font-extrabold tabular-nums", sp.medianShift != null && sp.medianShift <= cfg.speed ? "text-emerald-700" : "text-slate-900")}>{mins(sp.medianShift)}</p></div>
          <div><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Até {cfg.speed} min (meta)</p>
            {sp.underTarget == null ? <p className="text-sm text-slate-500">—</p> : <><div className="my-1.5 h-2 overflow-hidden rounded-full border border-slate-200 bg-slate-100"><div className="h-full rounded-full bg-blue-700" style={{ width: `${sp.underTarget}%` }} /></div><p className="text-xs text-slate-500">{sp.underTarget}% dos leads</p></>}</div>
          <div><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Mediana fora do expediente</p><p className="font-extrabold tabular-nums">{mins(sp.medianOff)}</p></div>
          <div><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Ainda sem mensagem nossa</p><p className={cn("font-extrabold tabular-nums", sp.noContact ? "text-red-600" : "text-emerald-700")}>{sp.noContact} leads</p></div>
        </div>}
      </Box>
    </div>

    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
      <Box title="Resposta por toque" sub={`Leads que entraram em cada etapa ${periodoTxt}, quantos responderam enquanto estavam nela e quantos foram para reunião`}>
        {pm?.touch.length ? <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr><th className={th}>Etapa / toque</th><th className={cn(th, "text-right")}>Entraram</th><th className={cn(th, "text-right")}>Responderam</th><th className={th}>Taxa</th><th className={cn(th, "text-right")}>Foram p/ reunião</th></tr></thead>
          <tbody>{pm.touch.map((t) => <tr key={t.stage}><td className={td}><b>{t.stage}</b><div className="text-xs text-slate-500">{TOQUE[t.stage] || ""}</div></td>
            <td className={cn(td, "text-right tabular-nums")}>{t.entered}</td><td className={cn(td, "text-right tabular-nums")}>{t.responded}</td>
            <td className={td}><div className="flex items-center gap-2"><div className="h-2 w-20 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-blue-700" style={{ width: `${t.responseRate || 0}%` }} /></div><span className="tabular-nums text-xs">{t.responseRate ?? 0}%</span></div></td>
            <td className={cn(td, "text-right tabular-nums")}>{t.toMeeting}</td></tr>)}</tbody></table></div>
          : <p className="p-4 text-sm text-slate-500">Nenhum lead entrou na cadência neste período.</p>}
      </Box>
      <AlertasSquad d={d} />
    </div>

    <TemplatesMeta d={d} />

    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <Box title="Fluxos e rotinas" right={<Button size="sm" onClick={() => setFluxo(true)}>+ Novo fluxo</Button>}>
        {horarios.map((h) => <div key={h} className="grid grid-cols-[62px_minmax(0,1fr)_auto] items-center gap-3 border-b border-slate-100 px-4 py-3">
          <span className="font-mono text-sm">{h}</span><div className="min-w-0"><b className="block text-sm">Rodada automática do Claude</b><span className="text-xs text-slate-500">Horário das Configurações</span></div>
          <Pill className="border border-slate-200 bg-slate-100 text-slate-500">Rotina do Mac</Pill></div>)}
        <div className="grid grid-cols-[62px_minmax(0,1fr)_auto] items-center gap-3 border-b border-slate-100 px-4 py-3">
          <span className="font-mono text-sm">10 min</span><div className="min-w-0"><b className="block text-sm">Monitor do servidor (lista, ligações, conversas e visão da IA)</b><span className="text-xs text-slate-500">7h às 19h, segunda a sábado</span></div>
          {d.activities ? <Pill className={Date.now() - Date.parse(d.activities.at) < 30 * 60_000 ? "bg-emerald-100 text-emerald-800" : "bg-amber-50 text-amber-800"}>última leitura {hhmm(d.activities.at)}</Pill> : <Pill className="border border-slate-200 bg-slate-100 text-slate-500">ainda não leu hoje</Pill>}</div>
        {d.flows.map((f) => <div key={f.id} className="grid grid-cols-[62px_minmax(0,1fr)_auto] items-center gap-3 border-b border-slate-100 px-4 py-3 last:border-0">
          <span className="font-mono text-xs text-slate-500">{ddmmhh(f.at).slice(0, 5)}</span>
          <div className="min-w-0"><b className="block text-sm">{f.nome}</b><span className="text-xs text-slate-500">{f.gatilho} {f.etapa} · {f.condicao} · espera {f.espera} d → {f.mensagem} → {f.depois}</span></div>
          <Pill className="bg-amber-50 text-amber-800">Rascunho · inativo</Pill></div>)}
        <p className="px-4 py-3 text-xs text-slate-500">Os fluxos em tempo real (quiz → 1º contato, avisos T-30 e T-5, funil 100k+) rodam no DataCrazy e ainda não informam o painel. Rascunho novo fica guardado e só passa a valer depois de montado e aprovado.</p>
      </Box>
      <Box title="Perdas registradas" sub={`Motivo escolhido na Lista do dia, ${periodoTxt}`}>
        {pm?.losses.length ? <div className="p-4"><Bars rows={pm.losses.map((l) => ({ label: l.reason, count: l.n }))} color={() => "#dc2626"} /></div>
          : <p className="p-4 text-sm text-slate-500">Nenhuma perda registrada neste período.</p>}
      </Box>
    </div>
    <NovoFluxo open={fluxo} onClose={() => setFluxo(false)} onSaved={() => { setFluxo(false); qc.invalidateQueries({ queryKey: ["comercial-sdr"] }); }} />
  </div>;
}

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const ddmm = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;

/** Cada template: o que diz, para que serve, quando sai e o número que o julga. Até a Meta aprovar, o número é o do toque manual do Henrique na mesma etapa. */
function TemplatesMeta({ d }: { d: SdrData }) {
  const [aberto, setAberto] = useState<string | null>(null);
  return <Box title="Templates na Meta" sub="10 templates enviados para aprovação em 05/11 (conta 1499981701530153), todos pendentes. Nenhum foi enviado ainda, então nenhum tem número. Os números aparecem aqui depois do primeiro envio de verdade.">
    <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr><th className={th}>Template</th><th className={th}>Para que serve</th><th className={th}>Vai ser julgado por</th><th className={cn(th, "text-right")}>Resultado</th></tr></thead>
      <tbody>{TEMPLATES.map((t) => {
        return <Fragment key={t.id}><tr className="cursor-pointer hover:bg-slate-50" onClick={() => setAberto(aberto === t.id ? null : t.id)}>
          <td className={td}><b>{t.nome}</b><div className="text-xs text-slate-500">{t.quando}</div><Pill className="mt-1 bg-amber-50 text-amber-800">Pendente na Meta</Pill></td>
          <td className={cn(td, "text-[13px]")}>{t.objetivo}</td>
          <td className={cn(td, "text-xs text-slate-600")}>{t.metrica}</td>
          <td className={cn(td, "text-right text-xs text-slate-400")}>Ainda não enviado</td>
        </tr>
        {aberto === t.id && <tr><td colSpan={4} className="border-b border-slate-100 bg-slate-50/70 px-4 py-3 text-[13px]">
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Texto (rascunho aprovado; a versão final está no gerenciador da Meta)</p>
          <p className="max-w-3xl rounded-md border border-slate-200 bg-white p-2.5">{t.texto}</p>
          <p className="mt-1.5 text-xs text-slate-600"><b>Botões:</b> {t.botoes} · <span className="font-mono">{t.id}</span></p>
        </td></tr>}</Fragment>;
      })}</tbody></table></div>
    <SemFonte>Quando aprovarem, cada template passa a mostrar envios, entregues, lidos, toques em botão e custo, lidos da conta do WhatsApp Business na Meta (só leitura). Isso precisa de um token de leitura no servidor.</SemFonte>
  </Box>;
}

function Node({ ic, cls, label, children }: { ic: string; cls: string; label: string; children: React.ReactNode }) {
  return <div className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-white p-2.5"><span className={cn("grid h-6 w-6 flex-none place-items-center rounded-md text-xs font-extrabold", cls)}>{ic}</span><div className="flex flex-1 flex-col gap-1 text-xs font-semibold text-slate-600">{label}{children}</div></div>;
}
const Conn = () => <div className="ml-6 h-3.5 w-0.5 bg-slate-200" />;
const FLOW_OPTS = {
  gatilho: ["Lead entrou na etapa", "Lead tocou num botão", "Lead sem resposta há X dias", "Preencheu o quiz"],
  etapa: ["NOVO LEAD", "D1", "D2", "D3", "D5", "D7", "Remarketing"],
  condicao: ["Grupo A", "100k+", "Todos"],
  mensagem: ["mm_cadencia_d2_v1", "mm_cadencia_d3_v1", "mm_cadencia_d5_vespera_v1", "Novo template (vai para a Meta)"],
  depois: ["Criar atividade Ligar para o Henrique", "Mover para a etapa seguinte", "Avisar o Kaue"],
};
function NovoFluxo({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ nome: "", gatilho: FLOW_OPTS.gatilho[0], etapa: FLOW_OPTS.etapa[0], condicao: FLOW_OPTS.condicao[0], espera: 1, mensagem: FLOW_OPTS.mensagem[0], depois: FLOW_OPTS.depois[0] });
  const [saving, setSaving] = useState(false);
  const sel = "w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 text-sm";
  const pick = (k: keyof typeof FLOW_OPTS) => <select aria-label={k} className={sel} value={(f as any)[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })}>{FLOW_OPTS[k].map((o) => <option key={o}>{o}</option>)}</select>;
  async function salvar() {
    setSaving(true);
    try { await apiPost("/api/comercial/sdr/fluxo", f); toast.success("Rascunho salvo. Fica inativo até ser montado e aprovado."); onSaved(); }
    catch (e) { toast.error((e as Error).message); } finally { setSaving(false); }
  }
  return <Sheet open={open} onOpenChange={(o) => !o && onClose()}>
    <SheetContent className="w-full overflow-y-auto sm:max-w-md">
      <SheetHeader><SheetTitle>Novo fluxo</SheetTitle><SheetDescription>Nasce desligado. Só começa a enviar depois de montado e ativado por quem aprova.</SheetDescription></SheetHeader>
      <div className="mt-4 flex flex-col gap-3">
        <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600" htmlFor="fluxo-nome">Nome<input id="fluxo-nome" className={sel} maxLength={80} placeholder="Ex.: reaquecer quem pediu a aula e sumiu" value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} /></label>
        <div className="flex flex-col">
          <Node ic="G" cls="bg-blue-50 text-blue-700" label="Gatilho">{pick("gatilho")}{pick("etapa")}</Node><Conn />
          <Node ic="?" cls="border border-slate-200 bg-slate-50 text-slate-500" label="Condição">{pick("condicao")}</Node><Conn />
          <Node ic="⏱" cls="border border-slate-200 bg-slate-50 text-slate-500" label="Esperar (dias)"><input aria-label="Dias de espera" type="number" min={0} max={30} className={sel} value={f.espera} onChange={(e) => setF({ ...f, espera: Number(e.target.value) })} /></Node><Conn />
          <Node ic="M" cls="bg-blue-50 text-blue-800" label="Mensagem">{pick("mensagem")}<span className="font-normal text-slate-500">Template fora da janela de 24 h é cobrado pela Meta.</span></Node><Conn />
          <Node ic="✓" cls="bg-emerald-100 text-emerald-800" label="Depois">{pick("depois")}</Node>
        </div>
        <Button disabled={saving || !f.nome.trim()} onClick={salvar}>{saving && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}Salvar como rascunho</Button>
      </div>
    </SheetContent>
  </Sheet>;
}

/** Sugestões do Squad de CRM com os números de hoje (cada uma mostra o problema medido). */
function AlertasSquad({ d }: { d: SdrData }) {
  const conv = d.conversations || [];
  const tarde = conv.filter((c) => c.lastFrom === "lead" && c.waitingSince && Number(new Date(Date.parse(c.waitingSince) - 3 * 3600_000).toISOString().slice(11, 13)) >= 16).length;
  const porAnuncio = new Map<string, number>();
  for (const v of d.metrics.salesOrigin) if (v.kind !== "organico") porAnuncio.set(v.ad || v.campaign || "sem anúncio", (porAnuncio.get(v.ad || v.campaign || "sem anúncio") || 0) + 1);
  const top = [...porAnuncio.entries()].sort((a, b) => b[1] - a[1])[0];
  const perdas = d.metrics.losses.reduce((s, l) => s + l.n, 0);
  const erros = d.rounds.filter((r) => r.status === "erro").length;
  const monitorOk = d.activities && Date.now() - Date.parse(d.activities.at) < 30 * 60_000;
  const items: [string, string, string, string][] = [
    ["Atribuição da venda", top ? `${top[1]} venda(s) do mês vieram de "${top[0]}". Concentre verba no que fecha, não no que só gera lead.` : "Nenhuma venda paga no mês ainda.", top ? "bg-emerald-100 text-emerald-800" : "border border-slate-200 bg-slate-100 text-slate-500", "custo por venda por anúncio"],
    ["Fila do fim do dia", tarde ? `${tarde} lead(s) escreveram depois das 16h e ainda esperam retorno.` : "Ninguém que escreveu depois das 16h está sem retorno.", tarde ? "bg-red-50 text-red-700" : "bg-emerald-100 text-emerald-800", "% respondidas no mesmo dia"],
    ["Motivo de perda", perdas ? `${perdas} perda(s) com motivo registrado no mês. Os motivos alimentam copy e tráfego.` : "Nenhuma perda com motivo no mês: peça ao Henrique para marcar o motivo ao perder.", perdas ? "bg-emerald-100 text-emerald-800" : "bg-amber-50 text-amber-800", "% de perdidos com motivo"],
    ["Saúde das rotinas", `${monitorOk ? "Monitor lendo normalmente" : "Monitor sem leitura recente"} · ${erros ? `${erros} rodada(s) com erro hoje` : "nenhuma rodada com erro hoje"} · IA ${d.aiUsage?.aiReady ? "ativa" : "sem chave"}.`, monitorOk && !erros ? "bg-emerald-100 text-emerald-800" : "bg-amber-50 text-amber-800", "rodadas ok ÷ previstas"],
  ];
  return <Box title="Sugestões do Squad de CRM" sub="Cada uma com o número de hoje">
    <div className="grid gap-3 p-4">{items.map(([t, x, tone, m]) => <div key={t} className="flex flex-col gap-1 rounded-lg border border-slate-200 p-3 text-sm"><div className="flex items-center justify-between gap-2"><b>{t}</b><Pill className={tone}>{tone.includes("emerald") ? "ok" : "atenção"}</Pill></div><span className="text-slate-600">{x}</span><span className="text-xs text-slate-400">Mede: {m}</span></div>)}</div>
  </Box>;
}
function AtualizarAnuncios({ metaUntil }: { metaUntil: string | null }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const velho = !metaUntil || metaUntil < new Date(Date.now() - 27 * 3600_000).toISOString().slice(0, 10);
  return <div className="flex items-center gap-2">{velho && <Pill className="bg-amber-50 text-amber-800">anúncios até {metaUntil ? metaUntil.split("-").reverse().slice(0, 2).join("/") : "—"}</Pill>}
    <Button size="sm" variant="outline" disabled={busy} onClick={async () => { setBusy(true); try { const r = await apiPost("/api/comercial/sdr/anuncios") as any; toast.success(r?.message || "Buscando."); setTimeout(() => qc.invalidateQueries({ queryKey: ["comercial-sdr"] }), 90_000); } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); } }}>Atualizar anúncios</Button></div>;
}

/* ---------- Custos ---------- */
function CustosTab({ d }: { d: SdrData }) {
  const c = d.metrics.costs, cfg = d.config;
  return <div className="space-y-4">
    <Box title="Tráfego deste mês" sub="Só leads de tráfego pago que entraram neste mês. Quiz não concluído não entra em nenhuma conta." right={<AtualizarAnuncios metaUntil={d.metaUntil} />}>
      <div className="grid gap-3 p-4 [grid-template-columns:repeat(auto-fit,minmax(150px,1fr))]">
        <Kpi title="Gasto Meta Ads" value={c.spendMonth == null ? "—" : brl(c.spendMonth)} sub={d.metaUntil ? `campanhas, até ${d.metaUntil.split("-").reverse().slice(0, 2).join("/")}` : "campanhas, no mês"} />
        <Kpi title="Leads de tráfego" value={String(c.leadsMonth)} sub={c.perLead == null ? "entraram no mês" : `custo por lead ${c.perLead.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}`} />
        <Kpi title="Reuniões" value={String(c.meetingsMonth)} sub="desses leads" />
        <Kpi title="Lead → reunião" value={c.leadToMeeting == null ? "—" : `${c.leadToMeeting.toLocaleString("pt-BR")}%`} sub="reuniões ÷ leads de tráfego" />
        <Kpi title="Vendas" value={String(c.wonMonth)} sub={c.wonMonthValue ? brl(c.wonMonthValue) : "desses leads"} />
        <Kpi title="Reunião → venda" value={c.meetingToSale == null ? "—" : `${c.meetingToSale.toLocaleString("pt-BR")}%`} sub="vendas ÷ reuniões" />
        <Kpi title="Custo por reunião" value={c.perMeeting == null ? "—" : brl(c.perMeeting)} sub="gasto ÷ reuniões" />
        <Kpi title="Custo por venda" value={c.perSale == null ? "—" : brl(c.perSale)} sub="gasto ÷ vendas" />
      </div>
    </Box>
    <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(220px,1fr))]">
      <Kpi title="Fecharam este mês · leads de outros meses" value={String(c.olderWon)} sub={c.olderWonValue ? `${brl(c.olderWonValue)} · fora da conta acima` : "fora da conta acima"} tone={c.olderWon ? "text-indigo-700" : undefined} />
    </div>
    <VendasOrigem d={d} />
    <div className="grid gap-4 lg:grid-cols-2">
      <Box title="Templates" sub={`Teto aprovado: ${brl(cfg.teto)} por mês · alerta em ${cfg.tetoal}%`}><SemFonte>O gasto com templates vem da cobrança da conta do WhatsApp Business na Meta, que o painel ainda não lê. Quando ler, este bloco mostra o gasto contra o teto e o custo por resposta de cada template.</SemFonte></Box>
      <ConsumoIA d={d} />
    </div>
  </div>;
}

const KIND: Record<string, [string, string]> = {
  "pago-mes": ["Pago · lead do mês", "bg-blue-50 text-blue-800"], "pago-anterior": ["Pago · lead de mês anterior", "bg-indigo-50 text-indigo-700"], organico: ["Orgânico", "bg-emerald-100 text-emerald-800"],
};
/** Todas as vendas do mês (pago e orgânico) e de onde cada uma veio. */
function VendasOrigem({ d }: { d: SdrData }) {
  const v = d.metrics.salesOrigin, k = d.metrics.salesByKind, total = v.length, meta = d.config.vendas;
  const valor = (n: number) => (n ? brl(n) : "—");
  return <Box title="Vendas do mês por origem" sub="Todas as vendas fechadas no mês, de lead novo ou antigo, pago ou orgânico">
    <div className="grid gap-3 p-4 [grid-template-columns:repeat(auto-fit,minmax(150px,1fr))]">
      <Kpi title="Vendas no mês" value={`${total} / ${meta}`} bar={(total / Math.max(1, meta)) * 100} sub={valor(v.reduce((s, x) => s + x.value, 0))} />
      <Kpi title="Pago · lead do mês" value={String(k["pago-mes"].n)} sub={valor(k["pago-mes"].value)} />
      <Kpi title="Pago · lead de mês anterior" value={String(k["pago-anterior"].n)} sub={valor(k["pago-anterior"].value)} />
      <Kpi title="Orgânico" value={String(k.organico.n)} sub={valor(k.organico.value)} />
    </div>
    {v.length ? <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr><th className={th}>Lead</th><th className={th}>Origem</th><th className={th}>De onde veio</th><th className={th}>Lead entrou</th><th className={cn(th, "text-right")}>Dias até fechar</th><th className={cn(th, "text-right")}>Valor</th></tr></thead>
      <tbody>{v.map((x, i) => <tr key={`${x.leadId}-${i}`}><td className={cn(td, "font-semibold")}>{x.name}</td><td className={td}><Pill className={KIND[x.kind][1]}>{KIND[x.kind][0]}</Pill></td>
        <td className={cn(td, "max-w-[22rem] text-xs text-slate-600")}>{x.kind === "organico" ? [x.source, ...x.tags].filter(Boolean).join(" · ") || "sem origem registrada" : <>{x.campaign || "—"}{x.ad && <div className="text-slate-400">{x.ad}</div>}</>}</td>
        <td className={cn(td, "tabular-nums")}>{ddmmhh(x.leadAt).slice(0, 5)}</td><td className={cn(td, "text-right tabular-nums")}>{x.days}</td><td className={cn(td, "text-right tabular-nums")}>{valor(x.value)}</td></tr>)}</tbody></table></div>
      : <p className="px-4 pb-4 text-sm text-slate-500">Nenhuma venda fechada neste mês ainda.</p>}
    <p className="px-4 pb-3 text-xs text-slate-500">Pago = o lead tem campanha ou anúncio da Meta no CRM. Orgânico = sem campanha. O custo por venda acima usa só o pago com lead do mês.</p>
  </Box>;
}

/** Consumo real da API do Claude (gravado pelo servidor a cada rodada). */
function ConsumoIA({ d }: { d: SdrData }) {
  const u = d.aiUsage || { months: {}, days: {} };
  const now = new Date(Date.now() - 3 * 3600_000).toISOString();
  const mes = u.months[now.slice(0, 7)], hoje = u.days[now.slice(0, 10)];
  const ready = u.aiReady;
  return <Box title="IA do Claude (API)" sub="Consumo real, gravado pelo servidor a cada rodada · confira com o console da Anthropic"
    right={ready === true ? <Pill className="bg-emerald-100 text-emerald-800">Chave ativa no servidor</Pill> : ready === false ? <Pill className="bg-amber-50 text-amber-800">Servidor sem a chave da API</Pill> : <Pill className="border border-slate-200 bg-slate-100 text-slate-500">Ainda não rodou</Pill>}>
    <div className="grid gap-3 p-4 [grid-template-columns:repeat(auto-fit,minmax(140px,1fr))]">
      <Kpi title="Gasto no mês" value={mes ? usd(mes.usd) : "US$ 0"} sub={mes ? `${mes.calls} chamadas` : "nenhuma chamada"} />
      <Kpi title="Gasto hoje" value={hoje ? usd(hoje.usd) : "US$ 0"} sub={hoje ? `${hoje.calls} chamadas` : "nenhuma chamada"} />
      <Kpi title="Custo por correção" value={mes?.calls ? usd(mes.usd / mes.calls) : "—"} sub="média do mês" />
      <Kpi title="Tokens no mês" value={mes ? (mes.input + mes.output + mes.cacheRead + mes.cacheWrite).toLocaleString("pt-BR") : "0"} sub={mes ? `${mes.cacheRead.toLocaleString("pt-BR")} lidos do cache` : "—"} />
    </div>
  </Box>;
}

/* ---------- Conversas ---------- */
const CONV_FILTROS: [string, string][] = [["todas", "Todas"], ["nos", "Esperando a gente"], ["lead", "Esperando o lead"], ["hoje", "Com mensagem hoje"], ["parado", "Sem resposta 3+ dias"], ["nunca", "Nunca respondeu"], ["fila", "Na lista de hoje"]];
function ConversasTab({ d }: { d: SdrData }) {
  const cv = d.metrics.conversations;
  const [f, setF] = useState("nos");
  const [busca, setBusca] = useState("");
  const [grupo, setGrupo] = useState("todos");
  const [aberto, setAberto] = useState<string | null>(null);
  const filaIds = useMemo(() => new Set(d.fila.map((x) => x.leadId)), [d.fila]);
  // Quem acabou de chegar também aparece aqui (as conversas do CRM só atualizam de hora em hora).
  const all = useMemo(() => {
    const base = d.conversations || [], have = new Set(base.map((c) => c.leadId));
    const extra: Conv[] = (d.chegando || []).filter((c) => !have.has(c.leadId)).map((c) => {
      const li = c.lastIn?.at || "", lo = c.lastOut?.at || "", fromLead = !!li && li >= lo;
      return { leadId: c.leadId, name: c.name, stage: "Novo lead", group: c.group, createdAt: c.createdAt, lastAt: li > lo ? li : lo || c.createdAt, lastFrom: fromLead ? "lead" : "nos",
        waitingSince: fromLead ? li : null, inToday: c.inCount || 0, outToday: c.outCount || 0, total: (c.inCount || 0) + (c.outCount || 0), responded: !!li, url: c.url || "", hasContext: false } as Conv;
    });
    return [...extra, ...base];
  }, [d.conversations, d.chegando]);
  const hoje = all.filter((c) => c.inToday + c.outToday > 0);
  const match = (k: string, c: Conv) => k === "todas" ? true : k === "nos" ? c.lastFrom === "lead" : k === "lead" ? c.lastFrom === "nos" : k === "hoje" ? c.inToday + c.outToday > 0
    : k === "parado" ? c.lastFrom === "nos" && Date.now() - Date.parse(c.lastAt) > 3 * 86_400_000 : k === "nunca" ? !c.responded : filaIds.has(c.leadId);
  const passa = (c: Conv) => match(f, c) && (grupo === "todos" || c.group === grupo);
  const termo = busca.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const lista = all.filter(passa).filter((c) => !termo || c.name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").includes(termo))
    .sort((a, b) => f === "nos" ? String(a.waitingSince).localeCompare(String(b.waitingSince)) : b.lastAt.localeCompare(a.lastAt));
  const maxH = Math.max(1, ...cv.byHour.map((h) => Math.max(h.inbound, h.outbound)));
  return <div className="space-y-4">
    <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(150px,1fr))]">
      <button type="button" className="text-left transition hover:brightness-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500" title="Clique para filtrar a lista abaixo" onClick={() => { setF("hoje"); document.getElementById("conv-lista")?.scrollIntoView({ behavior: "smooth", block: "start" }); }}>
        <Kpi title="Conversas com mensagem hoje" value={String(hoje.length)} sub={`${hoje.reduce((s, c) => s + c.inToday, 0)} recebidas · ${hoje.reduce((s, c) => s + c.outToday, 0)} enviadas`} />
      </button>
      <button type="button" className="text-left transition hover:brightness-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500" title="Clique para filtrar a lista abaixo" onClick={() => { setF("nos"); document.getElementById("conv-lista")?.scrollIntoView({ behavior: "smooth", block: "start" }); }}>
        <Kpi title="Esperando a gente" value={String(all.filter((c) => c.lastFrom === "lead").length)} sub="a última mensagem foi do lead" tone={all.some((c) => c.lastFrom === "lead") ? "text-red-600" : "text-emerald-700"} />
      </button>
      <Kpi title="Responderam · 7 dias" value={`${cv.responded} / ${cv.withConversation}`} sub="leads novos com conversa" />
      <button type="button" className="text-left transition hover:brightness-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500" title="Clique para filtrar a lista abaixo" onClick={() => { setF("parado"); document.getElementById("conv-lista")?.scrollIntoView({ behavior: "smooth", block: "start" }); }}>
        <Kpi title="Sem resposta 3+ dias" value={String(cv.awaitingLead3d)} sub="a última mensagem foi nossa" />
      </button>
      <Kpi title="Lidas pela IA" value={String(all.filter((c) => c.hasContext).length)} sub={`de ${all.length} conversas dos últimos 30 dias`} />
    </div>

    <div id="conv-lista" />
    <Box title="Conversas" sub="Últimos 30 dias, atualizadas de hora em hora pelo CRM (os leads da lista de hoje, a cada 10 min)"
      right={<input aria-label="Buscar lead" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar lead pelo nome" className="w-56 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm" />}>
      <div className="flex flex-wrap gap-1.5 border-b border-slate-100 px-4 py-2.5">{CONV_FILTROS.map(([k, t]) => <Chip key={k} on={f === k} onClick={() => setF(k)}>{t} <span className="opacity-60">{all.filter((c) => match(k, c)).length}</span></Chip>)}</div>
      <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-100 px-4 py-2 text-xs"><span className="mr-1 font-semibold text-slate-500">Grupo:</span>{["todos", "100k+", "Grupo A", "Grupo B", "Sem dado"].map((g) => <Chip key={g} on={grupo === g} onClick={() => setGrupo(g)}>{g === "todos" ? "Todos" : g} <span className="opacity-60">{all.filter((c) => match(f, c) && (g === "todos" || c.group === g)).length}</span></Chip>)}</div>
      {lista.length ? <div>{lista.slice(0, 400).map((c) => <ConvRow key={c.leadId} c={c} ctx={d.context?.[c.leadId]} cor={d.corrections[c.leadId]} inFila={filaIds.has(c.leadId)} open={aberto === c.leadId} toggle={() => setAberto(aberto === c.leadId ? null : c.leadId)} />)}
        {lista.length > 150 && <p className="px-4 py-2 text-xs text-slate-500">Mostrando 150 de {lista.length}. Use a busca para achar um lead.</p>}</div>
        : <p className="p-4 text-sm text-slate-500">Nenhuma conversa neste filtro.</p>}
    </Box>

    <div className="grid gap-4 lg:grid-cols-2">
      <MelhoresHorarios d={d} />
      <ObjecoesTabela d={d} />
    </div>
    <Travas d={d} />
  </div>;
}

/** Como contornar (Squad de CRM + banco de objeções do CÉREBRO), por palavra-chave do sinal lido pela IA. */
const CONTORNO: [RegExp, string][] = [
  [/s[oó]cio|esposa|marido|decisor/i, "\"Ótimo, traz ele no diagnóstico: aí ele vê os números junto e vocês decidem com tudo na mesa.\""],
  [/pre[cç]o|quanto custa|valor|caro|fora da realidade/i, "\"Antes do valor, vamos ver quanto está vazando hoje em Ads e preço. Esse é o número que importa.\" Preço só na ligação, nunca por mensagem."],
  [/caixa|dinheiro|or[cç]amento|limite|cart[aã]o/i, "\"Tem entrada mais parcelas ou PIX, a gente acha um formato.\" Se for sem caixa de verdade: anote a data de retorno."],
  [/ag[eê]ncia|equipe|fa[cç]o sozinho|j[aá] tem/i, "\"O diagnóstico mostra o que a sua equipe não está vendo. Aí você decide.\""],
  [/mentoria|curso|j[aá] fiz/i, "\"Mentoria ensina. A gente executa a conta todo dia com você.\" Se a mentoria termina em breve, marque o retorno para essa data."],
  [/tempo|quando|prazo|resultado/i, "\"Te mostro na call como são as primeiras semanas.\" Não prometa data de resultado."],
  [/garantia/i, "\"Garantia de resultado ninguém sério dá. O contrato tem a de arrependimento.\""],
  [/estoque|n[aã]o vende|n[aã]o fatura|come[cç]ando/i, "Fora do perfil de gestão agora: ofereça a comunidade e marque retorno. Não vale reunião."],
  [/sumiu|n[aã]o responde|sil[eê]ncio|engajamento baixo/i, "Mude o canal: áudio curto do Henrique + 2 horários concretos para a ligação."],
];
const contornoDe = (sinal: string) => CONTORNO.find(([re]) => re.test(sinal))?.[1] || "Sem roteiro no banco ainda: anote como o lead reagiu, entra no aprendizado semanal.";
function ObjecoesTabela({ d }: { d: SdrData }) {
  const [aberto, setAberto] = useState<string | null>(null);
  const v = d.signals || [];
  return <Box title="Objeções e sinais frequentes" sub="Lidos pela IA nas conversas analisadas · clique para ver os leads">
    {v.length ? <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr><th className={th}>Objeção / sinal</th><th className={cn(th, "text-right")}>Leads</th><th className={th}>Como contornar</th></tr></thead>
      <tbody>{v.map((g) => <Fragment key={g.sinal}><tr onClick={() => setAberto(aberto === g.sinal ? null : g.sinal)} className="cursor-pointer align-top hover:bg-slate-50">
        <td className={cn(td, "font-semibold")}>{g.sinal}</td><td className={cn(td, "text-right tabular-nums")}><Pill className="bg-violet-50 text-violet-700">{g.n}</Pill></td><td className={cn(td, "text-xs text-slate-600")}>{contornoDe(g.sinal)}</td></tr>
        {aberto === g.sinal && <tr><td colSpan={3} className="bg-slate-50 px-3 py-2 text-xs text-slate-600">Leads: {g.leads.join(", ")}{g.n > g.leads.length ? ` e mais ${g.n - g.leads.length}` : ""}. Abra em Conversas (busca pelo nome) para ler a visão de cada um.</td></tr>}</Fragment>)}</tbody></table></div>
      : <SemFonte>A IA ainda não leu conversas suficientes. Aparece conforme o monitor lê os leads.</SemFonte>}
  </Box>;
}

/** Melhores horários: quando mandamos e o lead responde em até 2 h (14 dias). */
function MelhoresHorarios({ d }: { d: SdrData }) {
  const h = d.metrics.hours || { rows: [], best: [] };
  const max = Math.max(1, ...h.rows.map((r) => r.rate || 0));
  return <Box title="Melhores horários" sub="Mensagens nossas por hora e quantos leads responderam em até 2 h · últimos 14 dias">
    {h.rows.length ? <div className="space-y-3 p-4">
      {h.best.length > 0 && <div className="flex flex-wrap gap-2">{h.best.map((b, i) => <div key={b.hour} className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm"><b className="text-emerald-800">{i + 1}º · {String(b.hour).padStart(2, "0")}h</b><div className="text-xs text-emerald-800">{b.rate}% respondem ({b.replied} de {b.sent})</div></div>)}</div>}
      <div className="space-y-1">{h.rows.map((r) => <div key={r.hour} className="grid grid-cols-[2.5rem_1fr_6.5rem] items-center gap-2 text-xs">
        <span className="tabular-nums text-slate-500">{String(r.hour).padStart(2, "0")}h</span>
        <div className="h-3 overflow-hidden rounded bg-slate-100"><div className="h-full rounded bg-emerald-600" style={{ width: `${((r.rate || 0) / max) * 100}%` }} /></div>
        <span className="text-right tabular-nums text-slate-600">{r.sent ? `${r.rate}% de ${r.sent}` : `${r.leadMsgs} do lead`}</span></div>)}</div>
      <p className="text-xs text-slate-500">Os 3 melhores só consideram horários com 5 envios ou mais.</p>
    </div> : <p className="p-4 text-sm text-slate-500">Sem mensagens suficientes.</p>}
  </Box>;
}

/** Onde as conversas travam e a lista das que não avançaram (lido pela IA, com o que fazer diferente). */
function Travas({ d }: { d: SdrData }) {
  const v = d.stalls || [];
  const [f, setF] = useState("Todas");
  const tipos = [...new Set(v.map((x) => x.tipo))];
  const porTipo = tipos.map((t) => ({ label: t, count: v.filter((x) => x.tipo === t).length, note: `${Math.round((v.filter((x) => x.tipo === t).length / Math.max(1, v.length)) * 100)}%` })).sort((a, b) => b.count - a.count);
  return <div className="grid gap-4 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
    <Box title="Onde as conversas travam" sub={`Das ${v.length} conversas que a IA viu paradas`}>
      {porTipo.length ? <div className="p-4"><Bars rows={porTipo} color={() => "#f59e0b"} /></div> : <SemFonte>Nenhuma conversa parada entre as que a IA leu.</SemFonte>}
    </Box>
    <Box title="Conversas que não avançaram" right={tipos.length ? <div className="flex flex-wrap gap-1.5">{["Todas", ...tipos].map((t) => <Chip key={t} on={f === t} onClick={() => setF(t)}>{t}</Chip>)}</div> : undefined}>
      {v.length ? v.filter((x) => f === "Todas" || x.tipo === f).map((x) => <div key={x.leadId} className="grid gap-3 border-b border-slate-100 px-4 py-3 last:border-0 md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <div><b>{x.name}</b> {x.lastAt && <span className="text-xs text-slate-500">· última msg {ddmmhh(x.lastAt)}</span>}<div className="mt-0.5"><Pill className="bg-amber-50 text-amber-800">{x.tipo}</Pill></div>
          {x.trecho && <div className="mt-1 border-l-2 border-slate-200 pl-2 text-xs text-slate-500">"{x.trecho}"</div>}
          <a href={x.url} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs font-bold text-blue-700">Abrir no DataCrazy <ExternalLink className="h-3 w-3" /></a></div>
        <div className="space-y-1.5 text-[13px]"><div><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Onde travou</p>{x.onde}</div><div><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">O que fazer diferente</p>{x.fazer}</div></div>
      </div>) : <p className="p-4 text-sm text-slate-500">Aparece conforme a IA lê as conversas (a visão é refeita quando chega mensagem nova ou a cada 24 h).</p>}
    </Box>
  </div>;
}

/** Uma conversa: situação, visão da IA (ou botão para ler agora), DataCrazy, campo para a IA e descarte de lixo. */
function ConvRow({ c, ctx, cor, inFila, open, toggle }: { c: Conv; ctx?: Ctx; cor?: { text: string; status: string; proposal?: Proposal; error?: string }; inFila: boolean; open: boolean; toggle: () => void }) {
  const qc = useQueryClient();
  const [text, setText] = useState(cor?.text || "");
  const [busy, setBusy] = useState(false);
  const abrirFicha = useFicha();
  async function run(fn: () => Promise<any>, ok?: string) {
    setBusy(true);
    try { const r = await fn(); toast.success(ok || r?.message || "Feito."); qc.invalidateQueries({ queryKey: ["comercial-sdr"] }); } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }
  return <div className="border-b border-slate-100 last:border-0">
    <button type="button" onClick={() => abrirFicha({ id: c.leadId, name: c.name })} title="Abrir a conversa, responder e preencher a ficha" className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-2.5 text-left text-sm hover:bg-slate-50 md:grid-cols-[minmax(0,1.4fr)_minmax(0,0.6fr)_minmax(0,1fr)_auto]">
      <span className="min-w-0"><b className="block truncate">{c.name}</b><span className="text-xs text-slate-500">{c.group} · entrou {ddmmhh(c.createdAt).slice(0, 5)}</span></span>
      <span className="hidden text-xs font-semibold md:block">{c.stage}</span>
      <span className="col-span-2 flex flex-wrap gap-1 md:col-span-1">
        {c.lastFrom === "lead" && c.waitingSince ? <Pill className="bg-red-50 text-red-700">esperando a gente há {since(c.waitingSince)}</Pill> : <Pill className="border border-slate-200 bg-slate-100 text-slate-600">última msg nossa há {since(c.lastAt)}</Pill>}
        {c.inToday + c.outToday > 0 && <Pill className="bg-blue-50 text-blue-700">hoje: {c.inToday} rec · {c.outToday} env</Pill>}
        {!c.responded && <Pill className="bg-amber-50 text-amber-800">nunca respondeu</Pill>}
        {inFila && <Pill className="bg-indigo-50 text-indigo-700">na lista</Pill>}
        {ctx?.ctx && <Pill className={ctx.ctx.temperatura === "quente" ? "bg-orange-100 text-orange-800" : ctx.ctx.temperatura === "morna" ? "bg-amber-50 text-amber-800" : "bg-sky-50 text-sky-700"}>{ctx.ctx.temperatura}</Pill>}
      </span>
      <span className="justify-self-end text-xs font-bold text-blue-700">Abrir e responder</span>
    </button>
    {false && open && <div className="grid gap-3 px-4 pb-3 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
      <div className="flex flex-col gap-2">
        {ctx?.ctx ? <VisaoIA c={ctx} /> : <div className="rounded-md border border-dashed border-slate-300 bg-slate-50 p-2.5 text-[13px] text-slate-600">A IA ainda não leu esta conversa.
          <Button size="sm" variant="outline" className="ml-2 h-7" disabled={busy} onClick={() => run(() => apiPost("/api/comercial/sdr/contexto", { leadId: c.leadId }))}>Ler com a IA agora</Button></div>}
        {ctx?.ctx && <Button size="sm" variant="outline" className="h-7 self-start" disabled={busy} onClick={() => run(() => apiPost("/api/comercial/sdr/contexto", { leadId: c.leadId }))}>Ler de novo</Button>}
        <div className="flex flex-wrap items-center gap-3">
          <Button size="sm" variant="outline" className="h-7" onClick={() => abrirFicha({ id: c.leadId, name: c.name })}>Abrir ficha</Button>
          <a href={c.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-bold text-blue-700">Abrir no DataCrazy <ExternalLink className="h-3 w-3" /></a>
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <label htmlFor={`cv-${c.leadId}`} className="flex flex-col gap-1 text-xs font-semibold text-slate-600">O que aconteceu (a IA atualiza o card na próxima rodada)
          <textarea id={`cv-${c.leadId}`} value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} placeholder="Ex.: já respondi pelo celular, quer ligação amanhã às 10h."
            className="min-h-[64px] resize-y rounded-md border border-slate-200 bg-white p-2 text-sm font-normal text-slate-900" /></label>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" className="h-8" disabled={busy || !text.trim()} onClick={() => run(() => apiPost("/api/comercial/sdr/correcao", { leadId: c.leadId, text }), "Salvo. A IA atualiza na próxima rodada.")}>Salvar para a IA</Button>
          <Button size="sm" variant="outline" className="h-8" disabled={busy} onClick={() => run(() => apiPost("/api/comercial/sdr/resultado", { leadId: c.leadId, result: "perdido", reason: "Lixo / não é lead" }), `${c.name} descartado como lixo.`)}>Descartar: é lixo</Button>
          {!inFila && <Button size="sm" variant="outline" className="h-8" disabled={busy} onClick={() => run(() => apiPost("/api/comercial/sdr/devolver", { leadId: c.leadId }), `${c.name} entrou na lista de hoje.`)}>Pôr na lista de hoje</Button>}
        </div>
        {cor?.proposal && <PropostaBox p={cor.proposal} leadId={c.leadId} status={cor.status} />}
      </div>
    </div>}
  </div>;
}

/* ---------- Aprendizado semanal ---------- */
function AprendizadoTab({ d }: { d: SdrData }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const l = d.learning || { weeks: [], playbook: [] };
  const w = l.weeks[0];
  const pend = w ? w.proposals.filter((p) => p.status === "pendente").length : 0;
  const days = Object.entries(d.aiUsage?.days || {}).sort(([a], [b]) => a.localeCompare(b)).slice(-14);
  const maxUsd = Math.max(0.0001, ...days.map(([, u]) => u.usd));
  async function run(fn: () => Promise<any>, ok?: string) {
    setBusy(true);
    try { const r = await fn(); toast.success(ok || r?.message || "Feito."); qc.invalidateQueries({ queryKey: ["comercial-sdr"] }); } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }
  return <div className="space-y-4">
    <Box title="Ciclo da semana" sub="Toda sexta às 17h o servidor estuda a semana e propõe melhorias na régua de ROI do Squad de CRM. Você aprova; o aprovado entra no playbook e a IA passa a seguir."
      right={d.isAdmin ? <Button size="sm" disabled={busy} onClick={() => run(() => apiPost("/api/comercial/sdr/aprendizado"))}>Gerar agora</Button> : undefined}>
      <div className="grid gap-3 p-4 [grid-template-columns:repeat(auto-fit,minmax(170px,1fr))]">
        {[["Lê tudo", "ligações, perdas, resposta por toque, sinais das conversas, vendas"], ["Encontra padrões", "o que gerou reunião, o que esfriou, objeções novas"], ["Propõe", "problema, ação, impacto em R$ e como medir"], ["Você aprova", "nada muda sem o seu OK"], ["Vira playbook", "a IA segue nas próximas leituras"]].map(([t, x], i) =>
          <div key={t} className="flex flex-col gap-1"><Pill className={cn("self-start", w && i < 3 ? "bg-emerald-100 text-emerald-800" : "border border-slate-200 bg-slate-100 text-slate-600")}>{i + 1}</Pill><b className="text-sm">{t}</b><span className="text-xs text-slate-500">{x}</span></div>)}
      </div>
    </Box>
    <Box title={w ? `Semana ${w.week}` : "Propostas da semana"} sub={w ? `Gerado em ${ddmmhh(w.at)}` : undefined}
      right={w ? <Pill className={pend ? "bg-amber-50 text-amber-800" : "bg-emerald-100 text-emerald-800"}>{pend ? `${pend} aguardando você` : "Tudo decidido"}</Pill> : undefined}>
      {w ? <>
        <p className="border-b border-slate-100 px-4 py-3 text-sm text-slate-700">{w.resumo}</p>
        {w.proposals.map((p) => <div key={p.id} className="grid items-start gap-3 border-b border-slate-100 px-4 py-3 last:border-0 md:grid-cols-[minmax(0,1fr)_auto]">
          <div className="min-w-0"><b className="text-sm">{p.titulo}</b> <Pill className="border border-slate-200 bg-slate-100 text-slate-500">{p.tipo}</Pill>
            <dl className="mt-1.5 grid grid-cols-[100px_minmax(0,1fr)] gap-x-2 gap-y-0.5 text-[13px]">
              <dt className="text-slate-500">Problema</dt><dd>{p.problema}</dd><dt className="text-slate-500">Ação</dt><dd>{p.acao}</dd>
              <dt className="text-slate-500">Impacto</dt><dd>{p.impacto}</dd><dt className="text-slate-500">Como medir</dt><dd>{p.como_medir}</dd>
              <dt className="text-slate-500">Evidência</dt><dd className="text-slate-600">{p.evidencia}</dd></dl></div>
          <div className="flex flex-wrap justify-end gap-1.5">{p.status === "pendente" ? (d.isAdmin ? <>
            <Button size="sm" variant="outline" className="h-8" disabled={busy} onClick={() => run(() => apiPut("/api/comercial/sdr/proposta", { id: p.id, status: "recusada" }), "Recusada.")}>Recusar</Button>
            <Button size="sm" className="h-8" disabled={busy} onClick={() => run(() => apiPut("/api/comercial/sdr/proposta", { id: p.id, status: "aprovada" }), "Aprovada. Entrou no playbook.")}>Aprovar</Button></> : <Pill className="bg-amber-50 text-amber-800">Aguardando quem aprova</Pill>)
            : <Pill className={p.status === "aprovada" ? "bg-emerald-100 text-emerald-800" : "border border-slate-200 bg-slate-100 text-slate-500"}>{p.status === "aprovada" ? "Aprovada · no playbook" : "Recusada"}{p.decidedBy ? ` · ${p.decidedBy}` : ""}</Pill>}</div>
        </div>)}
      </> : <SemFonte>A primeira semana roda na sexta às 17h. Para ver agora, clique em "Gerar agora".</SemFonte>}
    </Box>
    <div className="grid gap-4 lg:grid-cols-2">
      <Box title="Gasto da IA por dia" sub="Rodadas, monitor e aprendizado · cai à medida que o playbook evita leituras repetidas">
        {days.length ? <div className="p-4"><div className="flex h-36 items-end gap-2 border-b border-slate-200 pt-4">{days.map(([day, u], i) => <div key={day} className="flex h-full flex-1 flex-col items-center justify-end gap-1 text-[10px] text-slate-500">
          <b className="text-[11px] text-slate-900">{usd(u.usd)}</b><i className={cn("block w-full max-w-[34px] rounded-t-md", i === days.length - 1 ? "bg-green-600" : "bg-blue-700/85")} style={{ height: `${(u.usd / maxUsd) * 100}%` }} /><span>{day.slice(8)}/{day.slice(5, 7)}</span></div>)}</div></div>
          : <p className="p-4 text-sm text-slate-500">Nenhum gasto registrado ainda.</p>}
      </Box>
      <Box title={`Playbook do SDR · ${l.playbook.length} regra(s)`} sub="O que a IA já sabe e segue sem redescobrir">
        {l.playbook.length ? <ul className="list-disc space-y-1.5 p-4 pl-8 text-sm">{l.playbook.map((p) => <li key={p.at}><b className="tabular-nums">{ddmmhh(p.at).slice(0, 5)}</b> · {p.texto}</li>)}</ul>
          : <SemFonte>Começa com a primeira proposta aprovada.</SemFonte>}
      </Box>
    </div>
  </div>;
}

/* ---------- Rodadas ---------- */
function Elapsed({ from }: { from: string }) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(t); }, []);
  const s = Math.max(0, Math.floor((Date.now() - Date.parse(from)) / 1000));
  return <span className="tabular-nums"> · {s < 60 ? `${s}s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, "0")}s`}</span>;
}
const STEPS = ["Pedido criado", "Servidor pegou", "Processando", "Pronta"];
function RoundProgress({ r }: { r: Round }) {
  const qc = useQueryClient();
  const idx = r.status === "pronta" ? 3 : r.status === "andamento" ? 2 : r.pickedAt ? 1 : 0;
  const pct = r.status === "pronta" ? 100 : r.status === "andamento" ? Math.max(40, Math.min(95, r.progress?.pct ?? 50)) : r.pickedAt ? 30 : 10;
  const waitingMin = (Date.now() - Date.parse(r.at)) / 60_000;
  const [busy, setBusy] = useState(false);
  async function cancelar() {
    setBusy(true);
    try { await apiPost(`/api/comercial/sdr/rodada/${r.id}/cancelar`); toast.success("Pedido cancelado."); qc.invalidateQueries({ queryKey: ["comercial-sdr"] }); }
    catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }
  return <div className="space-y-3 p-4">
    <div className="flex flex-wrap items-center justify-between gap-2"><div><b className="text-sm">{r.label}</b><p className="text-xs text-slate-500">Pedida às {hhmm(r.at)} por {r.by}<Elapsed from={r.at} /></p></div>
      {r.status === "pedido" && <Button size="sm" variant="outline" className="h-8" disabled={busy} onClick={cancelar}>Cancelar pedido</Button>}</div>
    <div className="h-2.5 overflow-hidden rounded-full border border-slate-200 bg-slate-100"><div className={cn("h-full rounded-full transition-all", r.status === "erro" ? "bg-red-600" : "bg-blue-700", r.status !== "pronta" && r.status !== "erro" && "animate-pulse")} style={{ width: `${pct}%` }} /></div>
    <ol className="grid gap-2 text-xs [grid-template-columns:repeat(4,minmax(0,1fr))]">{STEPS.map((s, i) => <li key={s} className={cn("flex items-center gap-1.5", i <= idx ? "font-semibold text-slate-900" : "text-slate-400")}>
      <span className={cn("grid h-4 w-4 flex-none place-items-center rounded-full text-[10px] text-white", i < idx || r.status === "pronta" ? "bg-emerald-600" : i === idx ? "bg-blue-700" : "bg-slate-300")}>{i < idx || r.status === "pronta" ? "✓" : i + 1}</span>{s}</li>)}</ol>
    {r.progress?.step && r.status === "andamento" && <p className="text-xs text-slate-600">Agora: {r.progress.step}</p>}
    {r.usage?.calls ? <p className="text-xs text-slate-600">IA: {r.usage.calls} chamadas · {usd(r.usage.usd)}</p> : null}
    {r.status === "pedido" && waitingMin > 3 && <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
      O servidor ainda não pegou este pedido ({Math.floor(waitingMin)} min). Normalmente leva segundos. Se continuar parado, cancele e peça de novo; se repetir, avise o TI.</div>}
    {r.summary && <p className="text-xs text-slate-600">{r.summary}</p>}
  </div>;
}
function RodadasTab({ rounds }: { rounds: Round[] }) {
  const ativa = [...rounds].reverse().find((r) => r.status === "pedido" || r.status === "andamento");
  return <div className="space-y-4">
    {ativa && <Box title="Rodada em andamento"><RoundProgress r={ativa} /></Box>}
    {(() => { const ult = [...rounds].reverse().find((r) => r.status === "pronta" && r.details?.moves?.length); return ult ? <Box title="Avanços de etapa propostos na última rodada" sub={`Rodada das ${hhmm(ult.at)} · simulação, nada movido no CRM`}>
      <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr><th className={th}>Lead</th><th className={th}>De</th><th className={th}>Para</th></tr></thead>
        <tbody>{ult.details!.moves!.map((m) => <tr key={m.leadId}><td className={td}>{m.name}</td><td className={td}>{m.from}</td><td className={cn(td, "font-semibold")}>{m.to}</td></tr>)}</tbody></table></div></Box> : null; })()}
    <Box title="Rodadas de hoje" sub="Pedidas pelo botão Atualizar">
      {rounds.length ? <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr><th className={th}>Hora</th><th className={th}>Quem pediu</th><th className={th}>O quê</th><th className={th}>Estado</th><th className={cn(th, "text-right")}>Custo IA</th><th className={th}>Resultado</th></tr></thead>
        <tbody>{[...rounds].reverse().map((r) => <tr key={r.id}><td className={cn(td, "font-bold tabular-nums")}>{hhmm(r.at)}</td><td className={td}>{r.by}</td><td className={td}>{r.label}</td>
          <td className={td}><Pill className={RST[r.status][1]}>{(r.status === "pedido" || r.status === "andamento") && <Loader2 className="h-3 w-3 animate-spin" />}{RST[r.status][0]}</Pill></td><td className={cn(td, "text-right tabular-nums")}>{r.usage?.calls ? usd(r.usage.usd) : "—"}</td><td className={cn(td, "text-slate-500")}>{r.summary || "—"}</td></tr>)}</tbody></table></div>
        : <p className="p-4 text-sm text-slate-500">Nenhuma rodada pedida hoje. Use o botão Atualizar no topo.</p>}
    </Box>
    <Box title="Como o botão funciona"><div className="space-y-1.5 p-4 text-sm text-slate-600">
      <p>O botão cria um pedido e o servidor do painel processa na hora, sem depender de nenhum computador ligado. A barra acima mostra cada passo e o tempo.</p>
      <p>Parte fixa (fila, métricas, avanço de etapa pela cadência) não usa IA. A IA do Claude só lê as correções do Henrique e devolve uma proposta. Por enquanto tudo roda em simulação: as propostas aparecem aqui e nada é gravado no DataCrazy.</p>
      <p>A rodada só lê e atualiza cards. Nenhuma rodada manda mensagem para lead.</p>
      <p>Proteção: uma rodada por vez, no mínimo 10 min entre rodadas e o limite diário das Configurações. Pedido cancelado não conta.</p>
    </div></Box>
  </div>;
}

/* ---------- Configurações ---------- */
const FIELDS: { card: string; items: [string, string, "number" | "text" | "select", string[]?][] }[] = [
  { card: "Metas", items: [["fila", "Leads na fila do dia (vale na próxima rodada)", "number"], ["lig", "Ligações por dia", "number"], ["reun", "Reuniões por dia", "number"], ["vendas", "Vendas no mês", "number"], ["meta", "Meta do mês (R$)", "number"], ["super", "Super meta (R$)", "number"]] },
  { card: "Horários", items: [["ini", "Expediente do Henrique começa", "text"], ["agora", 'Botão "Pode ser agora" a partir de', "text"], ["fim", "Expediente termina", "text"], ["dias", "Dias de trabalho", "select", ["Segunda a sexta", "Segunda a sábado"]], ["aula", "Aula da comunidade (toque D5)", "text"], ["rot", "Rodadas automáticas", "text"]] },
  { card: "Tempos e alertas", items: [["speed", "Meta de 1º contato (min)", "number"], ["alerta", "Avisar o Kaue se lead novo ficar sem ligação (min)", "number"], ["avisos", "Avisos antes da ligação (min)", "text"], ["parado", "Lead parado na etapa (dias)", "number"], ["cad", "Dias da cadência", "text"], ["sumiu", "Sai da lista após o último toque (dias)", "number"]] },
  { card: "Custos e limites", items: [["teto", "Teto de gasto com templates (R$/mês)", "number"], ["tetoal", "Alertar quando passar de (%)", "number"], ["tok", "Limite de tokens por rodada (mil)", "number"], ["manual", "Rodadas manuais por dia", "number"]] },
  { card: "Quem aprova", items: [["apfluxo", "Ativar fluxo ou template novo", "select", ["Kaue", "Pedro", "Kaue e Pedro"]], ["apsinal", "Sinal de conversa que move etapa", "select", ["Automático, Henrique revisa", "Henrique confirma antes"]]] },
];
function ConfigTab({ cfg, history, isAdmin }: { cfg: Config; history: SdrData["history"]; isAdmin: boolean }) {
  const qc = useQueryClient();
  const [form, setForm] = useState<Config>(cfg);
  const [saving, setSaving] = useState(false);
  useEffect(() => setForm(cfg), [cfg]);
  const dirty = JSON.stringify(form) !== JSON.stringify(cfg);
  const set = (k: string, v: any) => setForm((f) => ({ ...f, [k]: v }));
  const move = (i: number, d: number) => setForm((f) => { const o = [...f.ordem]; [o[i], o[i + d]] = [o[i + d], o[i]]; return { ...f, ordem: o }; });
  async function salvar() {
    setSaving(true);
    try { const r = await apiPut("/api/comercial/sdr/config", form) as { changes: string[] }; toast.success(r.changes.length ? "Salvo. Vale a partir da próxima rodada." : "Nada mudou."); await qc.invalidateQueries({ queryKey: ["comercial-sdr"] }); }
    catch (e) { toast.error((e as Error).message); } finally { setSaving(false); }
  }
  const inp = "w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 text-sm font-normal text-slate-900";
  const fieldCard = (c: (typeof FIELDS)[number]) => <Box key={c.card} title={c.card}><div className="flex flex-col gap-2.5 p-4">{c.items.map(([k, label, type, opts]) =>
    <label key={k} htmlFor={`cfg-${k}`} className="flex flex-col gap-1 text-xs font-semibold text-slate-600">{label}
      {type === "select" ? <select id={`cfg-${k}`} disabled={c.card === "Quem aprova" && !isAdmin} title={c.card === "Quem aprova" && !isAdmin ? "Só administrador muda quem aprova" : undefined} className={cn(inp, "disabled:bg-slate-100 disabled:text-slate-500")} value={form[k]} onChange={(e) => set(k, e.target.value)}>{opts!.map((o) => <option key={o}>{o}</option>)}</select>
        : <input id={`cfg-${k}`} className={inp} type={type} value={form[k] ?? ""} onChange={(e) => set(k, type === "number" ? Number(e.target.value) : e.target.value)} />}
    </label>)}</div></Box>;
  return <div className="space-y-4">
    <div className={cn("flex flex-wrap items-center justify-between gap-2.5 rounded-xl border px-3.5 py-2.5", dirty ? "border-blue-700 bg-blue-50" : "border-slate-200 bg-white")}>
      <span className="text-xs text-slate-500">Mudanças valem a partir da próxima rodada. Tudo fica no histórico abaixo.</span>
      <div className="flex gap-2"><Button size="sm" variant="outline" disabled={!dirty || saving} onClick={() => setForm(cfg)}>Desfazer</Button><Button size="sm" disabled={!dirty || saving} onClick={salvar}>{saving && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}Salvar configurações</Button></div>
    </div>
    <div className="grid items-start gap-3 [grid-template-columns:repeat(auto-fit,minmax(280px,1fr))]">
      {FIELDS.slice(0, 3).map(fieldCard)}
      <Box title="Fila e prioridade"><div className="flex flex-col gap-2.5 p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Ordem da fila</p>
        <ol className="list-decimal space-y-1 pl-5 text-[13px]">{form.ordem.map((o, i) => <li key={o}><div className="flex items-center justify-between gap-2">{o}<span className="flex gap-1">
          <Button size="sm" variant="outline" className="h-7 px-2" aria-label="Subir" disabled={!i} onClick={() => move(i, -1)}>↑</Button>
          <Button size="sm" variant="outline" className="h-7 px-2" aria-label="Descer" disabled={i === form.ordem.length - 1} onClick={() => move(i, 1)}>↓</Button></span></div></li>)}</ol>
        <p className="mt-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Quem entra</p>
        <div className="flex flex-wrap gap-1.5">{Object.keys(form.grupos).map((g) => <Chip key={g} on={form.grupos[g]} onClick={() => set("grupos", { ...form.grupos, [g]: !form.grupos[g] })}>{g}</Chip>)}</div>
      </div></Box>
      {FIELDS.slice(3).map(fieldCard)}
    </div>
    <Box title="Histórico de mudanças">{history.length ? <ul className="list-disc space-y-1.5 p-4 pl-8 text-sm">{history.map((h, i) => <li key={i}><b className="tabular-nums">{ddmmhh(h.at)}</b> · {h.by} · {h.change}</li>)}</ul>
      : <p className="p-4 text-sm text-slate-500">Nenhuma mudança salva ainda. Os valores atuais são os combinados nas notas do projeto (04 e 05/11).</p>}</Box>
  </div>;
}
