import { BadgeLigacao } from "./AgendaTab";
import { Component, useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarPlus, Check, ChevronLeft, ChevronRight, Copy, ExternalLink, Loader2, Phone, Send, Clock } from "lucide-react";
import { toast } from "sonner";
import { apiPost, apiRequest } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { SdrData } from "@/pages/ComercialSdr";
import { useFicha, Ligacao, limpaNota, type FichaData } from "./LeadFicha";
import { brDay, diaCurto, horaCurta, horariosDisponiveis, primeiroNome, type Item } from "./fluxo";

const LOSS = ["Lixo / não é lead", "Sem caixa", "Fora do perfil", "Sumiu", "Decisor ausente", "Escolheu concorrente"];
const hhmm = (t: number) => new Date(t).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
const waLink = (phone: string) => `https://wa.me/${phone.replace(/\D/g, "")}`;
const TENTEI = (nome: string) => `Oi ${primeiroNome(nome)}, tentei te ligar agora há pouco e não consegui falar. Qual horário é melhor pra eu te ligar?`;
const TEMP: Record<string, string> = { quente: "bg-orange-100 text-orange-800", morna: "bg-amber-100 text-amber-800", fria: "bg-sky-100 text-sky-700" };

function Tag({ className, children }: { className?: string; children: React.ReactNode }) {
  return <span className={cn("inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold", className)}>{children}</span>;
}

/** Telefone do lead (vem da ficha; pede ao servidor para buscar se ainda não tem). */
function useTelefone(id: string) {
  const q = useQuery<FichaData>({ queryKey: ["sdr-ficha", id], retry: false, refetchOnWindowFocus: false, staleTime: 60_000,
    queryFn: () => apiRequest(`/api/comercial/sdr/lead/${id}`, { noCache: true }) as Promise<FichaData>,
    refetchInterval: (query) => (query.state.data && !query.state.data.fresh ? 3000 : false) });
  useEffect(() => { if (q.data && !q.data.fresh) apiPost(`/api/comercial/sdr/lead/${id}/ficha`).catch(() => undefined); }, [id, q.data?.fresh]);
  return { phone: q.data?.ficha?.phone || null, ficha: q.data?.ficha || null, data: q.data || null, carregando: q.isLoading };
}

const toLocalInput = (t: number) => new Date(t - 3 * 3600_000).toISOString().slice(0, 16);
const fromLocalInput = (v: string) => Date.parse(`${v}:00-03:00`);
const quando = (t: number) => new Date(t).toLocaleString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
function atBr(daysAhead: number, h: number, m: number) {
  const base = new Date(Date.now() - 3 * 3600_000); base.setUTCDate(base.getUTCDate() + daysAhead);
  return Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate(), h, m) + 3 * 3600_000;
}
function diaUtil(h: number, m: number, incluirHoje = false) {
  for (let d = incluirHoje ? 0 : 1; ; d++) { const t = atBr(d, h, m), dow = new Date(t - 3 * 3600_000).getUTCDay(); if (dow >= 1 && dow <= 5 && t > Date.now()) return t; }
}
const AGENDA_EMAIL = (import.meta.env.VITE_AGENDA_EMAIL as string | undefined) || "gestaofontana@gmail.com";
/** Link que abre o Google Agenda já preenchido (título, hora, descrição) com o Kaue como convidado. */
function linkAgenda(nome: string, at: number, descricao: string) {
  const f = (t: number) => new Date(t).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const q = new URLSearchParams({ action: "TEMPLATE", text: `Reunião Mercado Mind · ${nome}`, dates: `${f(at)}/${f(at + 30 * 60_000)}`, details: descricao, add: AGENDA_EMAIL, ctz: "America/Sao_Paulo" });
  return `https://calendar.google.com/calendar/render?${q.toString()}`;
}
/** Resumo do cadastro vindo numa anotação ("Origem: ... Perfil: a, b, c. Objetivo: ...") quebrado em pontos curtos. */
function pontosDoCadastro(t: string): { label: string; value: string; tom: string }[] {
  const out: { label: string; value: string; tom: string }[] = [];
  const re = /(Fatura\w*|Perfil|Objetivo|Origem|Marketplace|Cenário)\s*:\s*([^]*?)(?=(?:Fatura\w*|Perfil|Objetivo|Origem|Marketplace|Cenário)\s*:|$)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(t))) {
    const label = m[1], v = m[2].trim().replace(/[.\s]+$/, "");
    if (!v || /^cen[aá]rio$/i.test(label)) continue;
    if (/perfil/i.test(label)) v.split(/,\s*/).filter(Boolean).forEach((x) => out.push({ label: "Perfil", value: x, tom: "bg-indigo-100 text-indigo-900" }));
    else out.push({ label, value: v, tom: /objetivo/i.test(label) ? "bg-amber-100 text-amber-900" : /origem/i.test(label) ? "bg-slate-100 text-slate-600" : "bg-emerald-100 text-emerald-900" });
  }
  return out;
}
const tomFat = (v: string) => /100|200|300|500|mil|milh/i.test(v) && !/at[eé] 10|n[aã]o fatur|sem dado/i.test(v) ? "bg-emerald-600 text-white" : "bg-slate-200 text-slate-800";

/** Passo a passo do que fazer agora com este lead, em português claro. */
function proximoPasso(i: Item): { titulo: string; sub: string; tom: string } {
  if (i.respondeu) return { titulo: "Ele respondeu: leia o que disse, ligue e responda.", sub: "Lead que respondeu nunca vai para D1.", tom: "border-blue-300 bg-blue-50 text-blue-900" };
  if (/^D\d/.test(i.stage)) return { titulo: `Está em ${i.stage}: ligue de novo e mande o contato do dia.`, sub: "Se não atender, avise por mensagem e ele segue na cadência.", tom: "border-amber-300 bg-amber-50 text-amber-900" };
  return { titulo: "Está em D0 (lead novo): ligue agora.", sub: "Se não atender, mande a mensagem. Ele vai para “Em contato” e só entra no D1 se não responder até o fim do dia.", tom: "border-emerald-300 bg-emerald-50 text-emerald-900" };
}

/** Se alguma coisa quebrar nesta tela, mostra um aviso e deixa voltar, em vez de tela branca. */
export class FocoErro extends Component<{ children: React.ReactNode }, { erro: string | null }> {
  state = { erro: null as string | null };
  static getDerivedStateFromError(e: Error) { return { erro: e?.message || "erro" }; }
  componentDidCatch(e: Error) { console.error("[SDR foco]", e); }
  render() {
    if (!this.state.erro) return this.props.children;
    return <div className="mx-auto max-w-xl rounded-xl border border-red-200 bg-red-50 p-5 text-center">
      <p className="font-bold text-red-800">Algo deu errado nesta tela.</p>
      <p className="mt-1 text-xs text-red-700">{this.state.erro}</p>
      <Button className="mt-3" onClick={() => this.setState({ erro: null })}>Voltar para o lead</Button></div>;
  }
}

/** Escolha de horário em um clique: o que sobra de hoje e o próximo dia útil. */
function Slots({ hs, sel, onPick }: { hs: ReturnType<typeof horariosDisponiveis>; sel: number | null; onPick: (t: number) => void }) {
  const Grupo = ({ titulo, lista }: { titulo: string; lista: number[] }) => <div>
    <p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-slate-500">{titulo}</p>
    <div className="flex flex-wrap gap-1.5">{lista.map((t) => <button key={t} type="button" onClick={() => onPick(t)} className={cn("h-9 min-w-[64px] rounded-lg border px-3 text-sm font-bold", sel === t ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-200 bg-white text-slate-800 hover:border-emerald-400")}>{horaCurta(t)}</button>)}</div></div>;
  return <div className="space-y-2">
    {hs.hoje.length > 0 ? <Grupo titulo="Hoje" lista={hs.hoje} /> : <p className="text-xs text-slate-500">Sem horários livres hoje.</p>}
    <Grupo titulo={`Próximo dia útil · ${diaCurto(hs.proximoDia)}`} lista={hs.proximo} />
  </div>;
}

/**
 * Modo foco: um lead por vez, do começo ao fim.
 * Ligar → (não atendeu: mensagem) ou (atendeu: anotações + perguntas + desfecho) → próximo.
 * O lead com resultado sai da fila e vai para "Em contato".
 */
export function FocoView({ fila, contatadosHoje, total, d }: { fila: Item[]; contatadosHoje: number; total: number; d: SdrData }) {
  const qc = useQueryClient();
  const abrirFicha = useFicha();
  const [depois, setDepois] = useState<string[]>([]);
  const [atual, setAtual] = useState<{ item: Item; resultado?: string } | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [nota, setNota] = useState("");
  const ag = useQuery<{ items: { lead_id: string; at: string; status: string; source: string }[] }>({ queryKey: ["sdr-agenda"], queryFn: () => apiRequest("/api/comercial/sdr/agenda", { noCache: true }) as Promise<any>, refetchInterval: 30_000, retry: false, refetchOnWindowFocus: false });
  const agendadas = (ag.data?.items || []).filter((a) => a.status === "agendada");
  const [busy, setBusy] = useState<string | null>(null);
  const [perda, setPerda] = useState(false);
  const [motivo, setMotivo] = useState(LOSS[0]);
  const [msg, setMsg] = useState("");
  const [enviada, setEnviada] = useState(false);
  const [desfecho, setDesfecho] = useState<"reuniao" | "contato" | null>(null);
  const [quandoReu, setQuandoReu] = useState("");
  const [quandoRet, setQuandoRet] = useState("");
  const [fechado, setFechado] = useState<string | null>(null);

  // Prioridade: ligação combinada para agora (ou atrasada) → lead novo/quente (a ordem da fila) → o resto. "Deixar para depois" vai para o fim.
  const urgente = (id: string) => agendadas.some((a) => a.lead_id === id && Date.parse(a.at) < Date.now() + 30 * 60_000);
  const ordem = useMemo(() => {
    const ativos = fila.filter((i) => !depois.includes(i.id));
    return [...ativos.filter((i) => urgente(i.id)), ...ativos.filter((i) => !urgente(i.id)), ...fila.filter((i) => depois.includes(i.id))];
  }, [fila, depois, ag.data]);
  const item: Item | null = atual ? (atual.resultado ? atual.item : fila.find((i) => i.id === atual.item.id) || atual.item) : (sel && fila.find((i) => i.id === sel)) || ordem[0] || null;
  const idx = item ? Math.max(0, ordem.findIndex((i) => i.id === item.id)) : 0;
  const { phone, ficha, data } = useTelefone(item?.id || "");
  useEffect(() => { setNota(""); setPerda(false); setMsg(item ? TENTEI(item.name) : ""); setEnviada(false); setDesfecho(null); setQuandoReu(""); setQuandoRet(""); setFechado(null); }, [item?.id]);

  if (!item) return <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-8 text-center">
    <p className="text-2xl font-extrabold text-emerald-800">Primeiro contato zerado</p>
    <p className="mt-1 text-sm text-emerald-900">Todos os leads de hoje já foram chamados. Os que não responderem ficam em “Em contato” e, no fim do dia, vão para o D1.</p>
    <p className="mt-3 text-xs text-emerald-800">Chegou lead novo? Ele aparece aqui sozinho, em até 30 segundos.</p>
  </div>;

  const janelaAberta = !!item.janelaAte && item.janelaAte > Date.now() + 60_000;
  const resultado = atual?.resultado;
  const ctx = item.ctx?.ctx;
  const form = (item.chegou?.form?.length ? item.chegou.form : ficha?.form) || [];
  const fat = form.find((f) => /fatura/i.test(f.label));
  const outros = form.filter((f) => !/fatura/i.test(f.label));
  const min = Math.max(0, Math.round((Date.now() - Date.parse(item.createdAt || item.chegou?.createdAt || new Date().toISOString())) / 60_000));
  const passo = proximoPasso(item);
  const ehD0 = !/^D[1-7]/.test(item.stage); // a qualificação (10 perguntas) é só do primeiro contato; na cadência o lead já foi qualificado
  const combinada = agendadas.filter((a) => a.lead_id === item.id).sort((a, b) => a.at.localeCompare(b.at))[0];
  const todasNotas = [...(data?.notas || []).map((n) => ({ t: limpaNota(n.text), at: n.at })), ...(ficha?.notes || []).map((n) => ({ t: limpaNota(n.text), at: n.at || "" }))].filter((n) => n.t).sort((a, b) => b.at.localeCompare(a.at));
  // Quando o formulário não veio em campos, o resumo do cadastro está numa anotação do DataCrazy ("Perfil: ...").
  const cadastro = form.length ? null : todasNotas.find((n) => /perfil:|origem:|fatura/i.test(n.t)) || null;
  const notasRecentes = todasNotas.filter((n) => n !== cadastro).slice(0, 1);

  /** Anotação do Henrique (ex.: "bloqueado", "sem dinheiro agora"): vai para a ficha e para o DataCrazy, qualquer que seja o resultado. */
  async function salvarNota() {
    const t = nota.trim();
    if (!t || !item) return;
    setNota("");
    try { await apiPost(`/api/comercial/sdr/lead/${item.id}/nota`, { text: t }); qc.invalidateQueries({ queryKey: ["sdr-ficha", item.id] }); }
    catch (e) { setNota(t); toast.error((e as Error).message || "Não consegui salvar a anotação."); }
  }
  async function marcar(r: string, reason?: string) {
    if (!item) return false;
    setBusy(r);
    try {
      await salvarNota();
      await apiPost("/api/comercial/sdr/resultado", { leadId: item.id, result: r, reason });
      setAtual({ item, resultado: r }); setPerda(false);
      qc.invalidateQueries({ queryKey: ["comercial-sdr"] });
      return true;
    } catch (e) { toast.error((e as Error).message || "Não foi possível salvar."); return false; } finally { setBusy(null); }
  }
  async function perdido() { if (await marcar("perdido", motivo)) { setFechado("perdido"); toast.success(`${item!.name}: perdido`); } }
  function descricaoReuniao() {
    const q = data?.qualificacao?.answers || {};
    const linhas = [`Lead: ${item!.name}`, phone ? `Telefone: ${phone}` : "", ...form.map((f) => `${f.label}: ${f.value}`)];
    const resp = (data?.questions || []).map((t, i) => (q[String(i + 1)]?.trim() ? `${i + 1}. ${t}\n   → ${q[String(i + 1)].trim()}` : "")).filter(Boolean);
    const nota = (data?.notas || [])[0]?.text ? limpaNota(data!.notas[0].text) : "";
    return [...linhas.filter(Boolean), resp.length ? `\nQualificação:\n${resp.join("\n")}` : "", nota ? `\nAnotações da ligação:\n${nota}` : "", `\nFicha: ${location.origin}/comercial/operacao-sdr`].filter(Boolean).join("\n");
  }
  async function confirmarReuniao() {
    if (!quandoReu) return;
    const at = fromLocalInput(quandoReu);
    setBusy("reuniao");
    try {
      await salvarNota();
      await apiPost("/api/comercial/sdr/resultado", { leadId: item!.id, result: "reuniao", reason: null });
      await apiPost(`/api/comercial/sdr/lead/${item!.id}/nota`, { text: `Reunião marcada para ${quando(at)} (agendada pelo Henrique).` }).catch(() => undefined);
      window.open(linkAgenda(item!.name, at, descricaoReuniao()), "_blank", "noopener");
      setAtual({ item: item!, resultado: "reuniao" }); setFechado("reuniao");
      qc.invalidateQueries({ queryKey: ["comercial-sdr"] });
      toast.success(`Reunião marcada para ${quando(at)}. Confirme o convite na janela do Google Agenda.`);
    } catch (e) { toast.error((e as Error).message || "Não foi possível salvar a reunião."); } finally { setBusy(null); }
  }
  async function confirmarContato(at?: number) {
    setBusy("contato");
    try {
      if (at) await apiPost("/api/comercial/sdr/agenda", { leadId: item!.id, name: item!.name, at: new Date(at).toISOString() });
      setFechado("contato"); qc.invalidateQueries({ queryKey: ["sdr-agenda"] });
      toast.success(at ? `Ligação marcada para ${quando(at)}. Ele fica em “Em contato”.` : "Ele fica em “Em contato”.");
    } catch (e) { toast.error((e as Error).message || "Não foi possível marcar."); } finally { setBusy(null); }
  }
  async function enviar() {
    if (!item || !msg.trim()) return;
    setBusy("msg");
    try { await apiPost(`/api/comercial/sdr/lead/${item.id}/mensagem`, { text: msg.trim() }); setEnviada(true); toast.success("Mensagem enviando…"); qc.invalidateQueries({ queryKey: ["comercial-sdr"] }); }
    catch (e) { toast.error((e as Error).message || "Não foi possível enviar."); } finally { setBusy(null); }
  }
  async function copiar() {
    try { await navigator.clipboard.writeText(msg); setEnviada(true); toast.success("Mensagem copiada. Cole no WhatsApp do lead."); } catch { toast.error("Não consegui copiar. Selecione o texto e copie."); }
  }
  const proximo = () => { setAtual(null); setSel(null); };
  const deixarPraDepois = () => { if (item) setDepois((p) => [...p, item.id]); setAtual(null); setSel(null); };
  // Setas: vê o lead anterior ou o próximo sem mudar nada. Se chegar lead mais importante, ele aparece no topo da fila.
  const ir = (n: number) => { const alvo = ordem[idx + n]; if (alvo) { salvarNota(); setSel(alvo.id); setAtual(null); } };
  const hs = horariosDisponiveis();

  const feito = Math.min(total, contatadosHoje);
  return <div className="mx-auto max-w-3xl space-y-3">
    <div>
      <div className="mb-1 flex items-center justify-between gap-2 text-xs font-semibold text-slate-500">
        <span className="inline-flex items-center gap-1">
          <Button variant="outline" size="icon" className="h-8 w-8" aria-label="Lead anterior" disabled={idx <= 0 || !!resultado} onClick={() => ir(-1)}><ChevronLeft className="h-4 w-4" /></Button>
          <span className="px-1">Lead {Math.min(idx + 1, ordem.length)} de {ordem.length} na fila</span>
          <Button variant="outline" size="icon" className="h-8 w-8" aria-label="Próximo lead" disabled={idx >= ordem.length - 1 || !!resultado} onClick={() => ir(1)}><ChevronRight className="h-4 w-4" /></Button></span>
        <span>{feito} de {total} chamados hoje</span></div>
      <div className="h-2.5 overflow-hidden rounded-full bg-slate-200"><div className="h-full rounded-full bg-emerald-600 transition-all" style={{ width: `${total ? (feito / total) * 100 : 0}%` }} /></div>
    </div>

    <div className="rounded-2xl border-2 border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="truncate text-2xl font-extrabold text-slate-900">{item.name}</h2><BadgeLigacao leadId={item.id} />
          <p className="mt-0.5 text-sm text-slate-500">{item.fat} · {item.novo ? `chegou há ${min < 60 ? `${min} min` : `${Math.floor(min / 60)} h`}` : "da lista do dia"} · etapa {item.stage}</p>
          {item.chegou?.templateAt && !item.chegou.firstContactAt && <p className="mt-1.5"><span className="rounded-full bg-sky-100 px-2.5 py-0.5 text-xs font-bold text-sky-800">Template automático enviado às {new Date(item.chegou.templateAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" })} · falta o seu 1º contato</span></p>}
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Tag className={item.group === "100k+" ? "bg-violet-100 text-violet-800" : item.group === "Grupo A" ? "bg-blue-100 text-blue-800" : "bg-slate-100 text-slate-600"}>{item.group}</Tag>
          {ctx && <Tag className={TEMP[ctx.temperatura]}>{ctx.temperatura}</Tag>}
          {combinada && <Tag className="bg-fuchsia-100 text-fuchsia-800">{combinada.source === "lead_botao" ? "Ele pediu" : "Ligação marcada"}: {Date.parse(combinada.at) <= Date.now() + 5 * 60_000 ? "agora" : hhmm(Date.parse(combinada.at))}</Tag>}
          {janelaAberta ? <Tag className="bg-emerald-100 text-emerald-800">Pode responder grátis até {hhmm(item.janelaAte!)}</Tag> : <Tag className="bg-slate-100 text-slate-600">{item.janelaAte ? "Janela de 24 h fechada" : "Ainda não respondeu"}</Tag>}
        </div>
      </div>

      {!resultado && <p className={cn("mt-3 rounded-lg border px-3 py-2 text-sm", passo.tom)}><b>O que fazer agora:</b> {passo.titulo}<span className="block text-[12px] opacity-80">{passo.sub}</span></p>}

      <section className="mt-3 rounded-xl border border-indigo-200 bg-indigo-50/60 p-3">
        <p className="mb-2 text-xs font-bold uppercase tracking-wide text-indigo-700">O que ele preencheu</p>
        {form.length || cadastro ? <div className="flex flex-wrap items-center gap-1.5">
          {fat && <span className={cn("rounded-lg px-3 py-1.5 text-base font-extrabold", tomFat(fat.value))}>{fat.value}</span>}
          {item.fat && !fat && !cadastro && <span className={cn("rounded-lg px-3 py-1.5 text-base font-extrabold", tomFat(item.fat))}>{item.fat}</span>}
          {outros.map((f) => <span key={f.label} className="rounded-lg bg-white px-2.5 py-1 text-[13px] text-slate-800 ring-1 ring-indigo-100"><span className="text-slate-500">{f.label}:</span> <b>{f.value}</b></span>)}
          {cadastro && pontosDoCadastro(cadastro.t).map((p, i) => <span key={i} className={cn("rounded-lg px-2.5 py-1 text-[13px] font-semibold", p.tom)}>{p.label === "Perfil" ? p.value : `${p.label}: ${p.value}`}</span>)}
        </div> : <p className="text-sm text-slate-500">{ficha ? "Este lead não tem respostas de formulário." : "Lendo o formulário no DataCrazy…"}</p>}
      </section>

      {(ctx || item.chegou?.lastIn || notasRecentes.length > 0) && <section className="mt-2 space-y-1.5 rounded-xl border border-slate-200 bg-white p-3 text-[14px]">
        <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Situação atual</p>
        {ctx ? <p>{ctx.situacao || ctx.cenario}</p> : <p className="text-slate-500">Sem conversa ainda: é o primeiro contato.</p>}
        {ctx?.abordagem && <p className="rounded-md bg-emerald-50 px-2.5 py-1.5 text-emerald-900"><b>Como abrir a ligação:</b> {ctx.abordagem}</p>}
        {item.chegou?.lastIn && <p className="rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-blue-900"><b>Ele disse:</b> “{item.chegou.lastIn.text}”</p>}
        {notasRecentes[0] && <p className="line-clamp-2 text-[13px] text-slate-500"><b>Última anotação:</b> {notasRecentes[0].t}</p>}
      </section>}

      <section className="mt-2 rounded-xl border border-yellow-300 bg-yellow-50 p-3">
        <label htmlFor="foco-nota" className="mb-1 block text-xs font-bold uppercase tracking-wide text-yellow-800">Anotação (o que aconteceu, o que ele disse)</label>
        <textarea id="foco-nota" value={nota} onChange={(e) => setNota(e.target.value)} onBlur={salvarNota} maxLength={2000} placeholder="Ex.: me bloqueou · sem dinheiro agora, voltar em dezembro · pediu retorno quinta 15h"
          className="min-h-[64px] w-full resize-y rounded-lg border border-yellow-200 bg-white p-2.5 text-[14px]" />
        <p className="mt-1 text-[11px] text-yellow-800/80">Salva sozinha quando você marca o resultado e vai para a ficha e para o DataCrazy.</p>
      </section>

      {!resultado ? <>
        <div className="mt-5">
          <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">1 · Ligue</p>
          <div className="flex flex-wrap gap-2">
            {phone ? <a href={waLink(phone)} target="_blank" rel="noreferrer" className="inline-flex h-12 items-center gap-2 rounded-lg bg-emerald-600 px-6 text-base font-bold text-white hover:bg-emerald-700"><Phone className="h-5 w-5" />Ligar pelo WhatsApp</a>
              : <span className="inline-flex h-12 items-center gap-2 rounded-lg bg-slate-100 px-6 text-sm font-semibold text-slate-500"><Loader2 className="h-4 w-4 animate-spin" />Buscando o telefone…</span>}
            <Button variant="outline" className="h-12" onClick={() => abrirFicha({ id: item.id, name: item.name })}>Ver ficha completa</Button>
          </div>
        </div>
        <div className="mt-5">
          <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">2 · Como foi a ligação?</p>
          <div className="grid gap-2 sm:grid-cols-2">
            <Button className="h-16 flex-col bg-indigo-600 text-base font-bold hover:bg-indigo-700" disabled={!!busy} onClick={() => marcar("atendeu")}>{busy === "atendeu" && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Atendeu<span className="text-[11px] font-normal opacity-90">vou anotar e qualificar</span></Button>
            <Button className="h-16 flex-col bg-amber-500 text-base font-bold hover:bg-amber-600" disabled={!!busy} onClick={() => marcar("naoatendeu")}>{busy === "naoatendeu" && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Não atendeu<span className="text-[11px] font-normal opacity-90">aviso por mensagem; vai para “Em contato”</span></Button>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm">
            <button type="button" className="font-semibold text-red-700 underline-offset-2 hover:underline" onClick={() => setPerda((v) => !v)}>Lead inválido ou sem perfil (perdido)</button>
            <button type="button" className="text-slate-500 underline-offset-2 hover:underline" onClick={deixarPraDepois} title="Nada é alterado: ele só vai para o fim desta fila">Não consigo ligar agora · deixar para depois</button>
          </div>
          {perda && <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-3">
            <label className="text-sm font-semibold text-slate-700" htmlFor="foco-motivo">Motivo</label>
            <select id="foco-motivo" value={motivo} onChange={(e) => setMotivo(e.target.value)} className="rounded-md border border-slate-200 bg-white px-2 py-1.5 text-sm">{LOSS.map((m) => <option key={m}>{m}</option>)}</select>
            <Button className="h-9" disabled={!!busy} onClick={perdido}>Confirmar perda</Button></div>}
        </div>
      </> : <div className="mt-5 space-y-4">
        <p className="flex flex-wrap items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800"><Check className="h-4 w-4" />
          {fechado === "reuniao" ? "Reunião marcada e registrada. O lead sai da fila."
            : fechado === "perdido" ? "Lead perdido e registrado. Ele sai da fila."
            : fechado === "contato" ? "Anotado. Ele fica em “Em contato” para você retomar."
            : resultado === "naoatendeu" ? "Não atendeu · registrado. Agora mande a mensagem: ele vai para “Em contato”."
            : ehD0 ? "Atendeu · registrado. Anote a conversa e responda as perguntas abaixo." : "Atendeu · registrado. Anote a conversa e escolha o que ficou combinado."}
          {<button type="button" className="ml-auto rounded-md border border-emerald-300 bg-white px-2.5 py-1 text-xs font-bold text-emerald-800 hover:bg-emerald-100" onClick={() => { setAtual({ item }); setDesfecho(null); setPerda(false); setFechado(null); }}>Errei · corrigir resultado</button>}</p>

        {resultado === "naoatendeu" && <div>
          <p className="mb-1 text-xs font-bold uppercase tracking-wide text-slate-500">3 · Avise que tentou ligar</p>
          <textarea value={msg} onChange={(e) => setMsg(e.target.value)} maxLength={1000} className="min-h-[88px] w-full resize-y rounded-lg border border-slate-200 p-3 text-[15px]"
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && janelaAberta) { e.preventDefault(); if (!busy && !enviada) enviar(); } }} />
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {janelaAberta && <Button className="h-11 px-5 font-bold" disabled={!!busy || enviada || !msg.trim()} onClick={enviar}>{busy === "msg" ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Send className="mr-1 h-4 w-4" />}{enviada ? "Enviada" : "Enviar pelo painel"}</Button>}
            <Button variant={janelaAberta ? "outline" : "default"} className="h-11 px-5 font-bold" onClick={copiar}><Copy className="mr-1 h-4 w-4" />{enviada && !janelaAberta ? "Copiada" : "Copiar para o WhatsApp"}</Button>
            {!janelaAberta && <span className="text-xs text-slate-500">A janela de 24 h está fechada: cole a mensagem no WhatsApp do celular.</span>}
          </div>
        </div>}

        {resultado === "atendeu" && !fechado && <>
          {ehD0 && (data ? <Ligacao leadId={item.id} d={data} foco /> : <Loader2 className="mx-auto h-5 w-5 animate-spin text-blue-600" />)}
          <div className="rounded-xl border-2 border-indigo-200 bg-indigo-50/50 p-3">
            <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-600">E agora, o que ficou combinado?</p>
            <div className="grid gap-2 sm:grid-cols-3">
              <Button variant={desfecho === "reuniao" ? "default" : "outline"} className="h-12 bg-white font-bold data-[active=true]:bg-emerald-600" onClick={() => setDesfecho("reuniao")}><CalendarPlus className="mr-1 h-4 w-4" />Marcar reunião</Button>
              <Button variant={desfecho === "contato" ? "default" : "outline"} className="h-12 font-bold" onClick={() => setDesfecho("contato")}><Clock className="mr-1 h-4 w-4" />Segue em contato</Button>
              <Button variant="outline" className="h-12 border-red-200 font-bold text-red-700" onClick={() => setPerda((v) => !v)}>Perdido</Button>
            </div>
            {perda && <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-3">
              <select aria-label="Motivo da perda" value={motivo} onChange={(e) => setMotivo(e.target.value)} className="rounded-md border border-slate-200 bg-white px-2 py-1.5 text-sm">{LOSS.map((m) => <option key={m}>{m}</option>)}</select>
              <Button className="h-9" disabled={!!busy} onClick={perdido}>Confirmar perda</Button></div>}
            {desfecho === "reuniao" && <div className="mt-3 space-y-2">
              <p className="text-sm text-slate-700">Escolha o dia e a hora da reunião. Abro o Google Agenda já preenchido (nome, respostas do formulário e da qualificação) com o Kaue como convidado.</p>
              <Slots hs={hs} sel={quandoReu ? fromLocalInput(quandoReu) : null} onPick={(t) => setQuandoReu(toLocalInput(t))} />
              <div className="flex flex-wrap items-center gap-2">
                <Button className="h-10 bg-emerald-600 font-bold hover:bg-emerald-700" disabled={!quandoReu || !!busy} onClick={confirmarReuniao}>{busy === "reuniao" && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Confirmar reunião{quandoReu ? ` · ${quando(fromLocalInput(quandoReu))}` : ""}</Button>
                <Button variant="ghost" className="h-10 text-slate-500" onClick={() => { setDesfecho(null); setQuandoReu(""); }}>Cancelar</Button></div>
            </div>}
            {desfecho === "contato" && <div className="mt-3 space-y-2">
              <p className="text-sm text-slate-700">Quando ligar de novo? (Opcional: sem horário ele só fica em “Em contato”.)</p>
              <Slots hs={hs} sel={quandoRet ? fromLocalInput(quandoRet) : null} onPick={(t) => setQuandoRet(toLocalInput(t))} />
              <div className="flex flex-wrap items-center gap-2">
                <Button className="h-10 font-bold" disabled={!quandoRet || !!busy} onClick={() => confirmarContato(fromLocalInput(quandoRet))}>Marcar ligação{quandoRet ? ` · ${quando(fromLocalInput(quandoRet))}` : ""}</Button>
                <Button variant="outline" className="h-10" disabled={!!busy} onClick={() => confirmarContato()}>Só deixar em contato</Button>
                <Button variant="ghost" className="h-10 text-slate-500" onClick={() => { setDesfecho(null); setQuandoRet(""); }}>Cancelar</Button></div>
            </div>}
          </div>
        </>}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <a href={item.row?.url || `https://crm.datacrazy.io/leads/${item.id}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-blue-700">DataCrazy <ExternalLink className="h-3 w-3" /></a>
          <Button className="h-12 px-8 text-base font-bold" onClick={proximo} disabled={resultado === "atendeu" && !fechado}>{resultado === "atendeu" && !fechado ? "Escolha o que ficou combinado" : "Próximo lead →"}</Button>
        </div>
      </div>}
    </div>
    <p className="text-center text-xs text-slate-400">Errou um clique? Abra a ficha do lead e corrija o resultado. {brDay().split("-").reverse().slice(0, 2).join("/")}</p>
  </div>;
}
