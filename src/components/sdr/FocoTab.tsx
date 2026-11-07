import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, ExternalLink, Loader2, Phone, Send, SkipForward } from "lucide-react";
import { toast } from "sonner";
import { apiPost, apiRequest } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { SdrData } from "@/pages/ComercialSdr";
import { useFicha, type FichaData } from "./LeadFicha";
import { brDay, primeiroNome, type Item } from "./fluxo";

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
  return { phone: q.data?.ficha?.phone || null, ficha: q.data?.ficha || null, carregando: q.isLoading };
}

/**
 * Modo foco: um lead por vez, do começo ao fim (ligar → como foi → mensagem → próximo).
 * O lead que recebe resultado sai da fila sozinho e vai para "Em contato".
 */
export function FocoView({ fila, contatadosHoje, total, d }: { fila: Item[]; contatadosHoje: number; total: number; d: SdrData }) {
  const qc = useQueryClient();
  const abrirFicha = useFicha();
  const [pulados, setPulados] = useState<string[]>([]);
  const [atual, setAtual] = useState<{ item: Item; resultado?: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [perda, setPerda] = useState(false);
  const [motivo, setMotivo] = useState(LOSS[0]);
  const [msg, setMsg] = useState("");
  const [enviada, setEnviada] = useState(false);

  const ordem = useMemo(() => [...fila.filter((i) => !pulados.includes(i.id)), ...fila.filter((i) => pulados.includes(i.id))], [fila, pulados]);
  const item: Item | null = atual ? (atual.resultado ? atual.item : fila.find((i) => i.id === atual.item.id) || atual.item) : ordem[0] || null;
  const idx = item ? Math.max(0, ordem.findIndex((i) => i.id === item.id)) : 0;
  const { phone } = useTelefone(item?.id || "");
  useEffect(() => { setPerda(false); setMsg(item ? TENTEI(item.name) : ""); setEnviada(false); }, [item?.id]);

  if (!item) return <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-8 text-center">
    <p className="text-2xl font-extrabold text-emerald-800">Primeiro contato zerado</p>
    <p className="mt-1 text-sm text-emerald-900">Todos os leads de hoje já foram chamados. Os que não responderem ficam em “Em contato” até o fim do dia.</p>
    <p className="mt-3 text-xs text-emerald-800">Chegou lead novo? Ele aparece aqui sozinho, em até 30 segundos.</p>
  </div>;

  const janelaAberta = !!item.janelaAte && item.janelaAte > Date.now() + 60_000;
  const resultado = atual?.resultado;
  const ctx = item.ctx?.ctx;
  const form = item.chegou?.form || [];
  const min = Math.max(0, Math.round((Date.now() - Date.parse(item.createdAt || item.chegou?.createdAt || new Date().toISOString())) / 60_000));

  async function marcar(r: string, reason?: string) {
    if (!item) return;
    setBusy(r);
    try {
      await apiPost("/api/comercial/sdr/resultado", { leadId: item.id, result: r, reason });
      setAtual({ item, resultado: r }); setPerda(false);
      qc.invalidateQueries({ queryKey: ["comercial-sdr"] });
      if (r !== "naoatendeu") toast.success(`${item.name}: ${({ atendeu: "atendeu", reuniao: "reunião agendada", perdido: "perdido" } as Record<string, string>)[r]}`);
    } catch (e) { toast.error((e as Error).message || "Não foi possível salvar."); } finally { setBusy(null); }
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
  const proximo = (pular = false) => { if (pular && item) setPulados((p) => [...p, item.id]); setAtual(null); };

  const feito = Math.min(total, contatadosHoje);
  return <div className="mx-auto max-w-3xl space-y-3">
    <div>
      <div className="mb-1 flex items-center justify-between text-xs font-semibold text-slate-500">
        <span>Lead {Math.min(idx + 1, ordem.length)} de {ordem.length} na fila</span><span>{feito} de {total} chamados hoje</span></div>
      <div className="h-2.5 overflow-hidden rounded-full bg-slate-200"><div className="h-full rounded-full bg-emerald-600 transition-all" style={{ width: `${total ? (feito / total) * 100 : 0}%` }} /></div>
    </div>

    <div className="rounded-2xl border-2 border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="truncate text-2xl font-extrabold text-slate-900">{item.name}</h2>
          <p className="mt-0.5 text-sm text-slate-500">{item.fat} · {item.novo ? `chegou há ${min < 60 ? `${min} min` : `${Math.floor(min / 60)} h`}` : "da lista do dia"} · etapa {item.stage}</p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Tag className={item.group === "100k+" ? "bg-violet-100 text-violet-800" : item.group === "Grupo A" ? "bg-blue-100 text-blue-800" : "bg-slate-100 text-slate-600"}>{item.group}</Tag>
          {ctx && <Tag className={TEMP[ctx.temperatura]}>{ctx.temperatura}</Tag>}
          {janelaAberta ? <Tag className="bg-emerald-100 text-emerald-800">Pode responder grátis até {hhmm(item.janelaAte!)}</Tag> : <Tag className="bg-slate-100 text-slate-600">{item.janelaAte ? "Janela de 24 h fechada" : "Ainda não respondeu"}</Tag>}
        </div>
      </div>

      {(ctx || form.length > 0) && <div className="mt-4 space-y-2 rounded-xl bg-slate-50 p-3 text-[14px]">
        {ctx && <p><b>Situação:</b> {ctx.situacao || ctx.cenario}</p>}
        {ctx?.abordagem && <p><b>Como abrir a ligação:</b> {ctx.abordagem}</p>}
        {!ctx && form.slice(0, 4).map((f) => <p key={f.label} className="text-slate-700"><b>{f.label}:</b> {f.value}</p>)}
        {item.chegou?.lastIn && <p className="rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-blue-900"><b>Ele disse:</b> “{item.chegou.lastIn.text}”</p>}
      </div>}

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
          <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">2 · Como foi?</p>
          <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
            <Button className="h-14 bg-amber-500 text-base font-bold hover:bg-amber-600" disabled={!!busy} onClick={() => marcar("naoatendeu")}>{busy === "naoatendeu" && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Não atendeu</Button>
            <Button className="h-14 bg-indigo-600 text-base font-bold hover:bg-indigo-700" disabled={!!busy} onClick={() => marcar("atendeu")}>{busy === "atendeu" && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Atendeu</Button>
            <Button className="h-14 bg-emerald-600 text-base font-bold hover:bg-emerald-700" disabled={!!busy} onClick={() => marcar("reuniao")}>{busy === "reuniao" && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Marcou reunião</Button>
            <Button variant="outline" className="h-14 border-red-200 text-base font-bold text-red-700" disabled={!!busy} onClick={() => setPerda((v) => !v)}>Perdido</Button>
          </div>
          {perda && <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-3">
            <label className="text-sm font-semibold text-slate-700" htmlFor="foco-motivo">Motivo</label>
            <select id="foco-motivo" value={motivo} onChange={(e) => setMotivo(e.target.value)} className="rounded-md border border-slate-200 bg-white px-2 py-1.5 text-sm">{LOSS.map((m) => <option key={m}>{m}</option>)}</select>
            <Button className="h-9" disabled={!!busy} onClick={() => marcar("perdido", motivo)}>Confirmar perda</Button></div>}
        </div>
        <div className="mt-4 flex justify-end"><Button variant="ghost" className="text-slate-500" onClick={() => proximo(true)}><SkipForward className="mr-1 h-4 w-4" />Pular para o final da fila</Button></div>
      </> : <div className="mt-5 space-y-3">
        <p className="flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800"><Check className="h-4 w-4" />
          {({ naoatendeu: "Não atendeu · salvo e anotado no DataCrazy. Ele vai para “Em contato”.", atendeu: "Atendeu · salvo. Ele vai para “Em contato”.", reuniao: "Reunião marcada · salvo.", perdido: "Perdido · salvo." } as Record<string, string>)[resultado]}</p>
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
        {resultado === "atendeu" && <div className="flex flex-wrap gap-2 text-sm">
          <Button variant="outline" onClick={() => abrirFicha({ id: item.id, name: item.name })}>Marcar retorno ou reunião na ficha</Button>
          <Button variant="outline" className="border-red-200 text-red-700" onClick={() => setPerda((v) => !v)}>Perdeu o lead</Button>
          {perda && <span className="flex items-center gap-2"><select value={motivo} onChange={(e) => setMotivo(e.target.value)} className="rounded-md border border-slate-200 bg-white px-2 py-1.5">{LOSS.map((m) => <option key={m}>{m}</option>)}</select><Button className="h-9" onClick={() => marcar("perdido", motivo)}>Confirmar</Button></span>}
        </div>}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <a href={item.row?.url || `https://crm.datacrazy.io/leads/${item.id}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-blue-700">DataCrazy <ExternalLink className="h-3 w-3" /></a>
          <Button className="h-12 px-8 text-base font-bold" onClick={() => proximo(false)}>Próximo lead →</Button>
        </div>
      </div>}
    </div>
    <p className="text-center text-xs text-slate-400">Errou um clique? Abra a ficha do lead e corrija o resultado. {brDay().split("-").reverse().slice(0, 2).join("/")}</p>
  </div>;
}
