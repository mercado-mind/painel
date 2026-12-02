import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiPost, apiRequest } from "@/lib/api";
import { cn } from "@/lib/utils";
import { Ajuda } from "./Ajuda";

type Trilha = "publicidade" | "comunidade" | "curso";
type Envio = { cod: string; at: string; modo: "simulacao" | "real"; erro?: string | null; pulado?: boolean };
type Passo = { cod: string; tpl: string; trilha: Trilha; dia: number; titulo: string; vars: string[] };
type Lead = { lead_id: string; nome: string | null; trilha: Trilha; faturamento: string | null; ads: string | null; entrou_em: string; enviados: Envio[]; prazo_at: string | null; proximo_cod: string | null; proximo_em: string | null; saiu_em: string | null; motivo_saida: string | null; pausado_em?: string | null; origem?: string | null; material?: string | null };
type Cfg = { ativa: boolean; modo: "simulacao" | "real"; dias: number[]; janela: string; fimEnvio: string; aulaHora: string; aulaTema: string; soTelefones: string[]; orcamentoMes: number; custo: number };
type Resultado = { trilha: Trilha; entraram: number; naTrilha: number; conversando: number; saidas: Record<string, number>; respondeu: number; enviosReais: number; custo: number };
type Resp = { cfg: Cfg; resultados?: Resultado[]; gasto?: { envios: number; gasto: number }; grupo: { at: string; jid: string | null; telefones: number; semTelefone: number; erro: string | null } | null; passos: Passo[]; passosIg?: Passo[]; nomes: Record<Trilha, string>; leads: Lead[] };

const TRILHAS: Trilha[] = ["publicidade", "comunidade", "curso"];
const QUEM: Record<Trilha, string> = { publicidade: "Fatura R$ 30 mil ou mais (ou em branco): ligação e análise gratuita", comunidade: "Fatura até R$ 30 mil: comunidade R$ 47,90, depois grátis por 48 h", curso: "Não fatura: curso R$ 97,90, depois R$ 49,90 por 48 h" };
const quando = (iso: string | null) => (iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }) : "—");
const DIAS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const inp = "rounded-md border border-slate-300 px-2 py-1.5 text-sm disabled:bg-slate-50";

/** Cadência por trilha (27/11): o que cada trilha manda, quem está em cada passo, quem saiu e por quê, e os controles. */
export type TrilhasResp = Resp;
export function TrilhasTab({ isAdmin = false }: { isAdmin?: boolean }) {
  const q = useQuery<Resp>({ queryKey: ["sdr-trilhas"], queryFn: () => apiRequest("/api/comercial/sdr/trilhas", { noCache: true }) as Promise<Resp>, refetchInterval: 60_000, retry: false, refetchOnWindowFocus: false });
  const [ver, setVer] = useState<"ativos" | "sairam">("ativos");
  if (q.isLoading) return <div className="flex items-center gap-2 p-6 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Carregando as trilhas…</div>;
  if (q.isError || !q.data) return <div className="rounded-md border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">{(q.error as any)?.message || "Não foi possível ler as trilhas."}</div>;
  const d = q.data;
  const ativos = d.leads.filter((l) => !l.saiu_em), sairam = d.leads.filter((l) => l.saiu_em);
  return <div className="space-y-4">
    <Estado d={d} ativos={ativos.length} />
    <div className="grid gap-3 lg:grid-cols-3">{TRILHAS.map((t) => <Coluna key={t} t={t} d={d} leads={ativos.filter((l) => l.trilha === t)} />)}</div>
    {d.resultados && <Resultados r={d.resultados} nomes={d.nomes} />}
    <section className="rounded-lg border border-slate-200 bg-white">
      <div className="flex items-center gap-2 border-b border-slate-100 px-4 py-3">
        <h3 className="text-sm font-bold text-slate-900">Leads nas trilhas</h3>
        <div className="ml-auto flex gap-1">{([["ativos", `Na trilha (${ativos.length})`], ["sairam", `Saíram nos últimos 30 dias (${sairam.length})`]] as const).map(([k, t]) => <button key={k} onClick={() => setVer(k)} className={cn("rounded-md px-2.5 py-1 text-xs font-bold", ver === k ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600")}>{t}</button>)}</div>
      </div>
      <Lista leads={ver === "ativos" ? ativos : sairam} d={d} isAdmin={isAdmin} saiu={ver === "sairam"} />
    </section>
    <p className="text-xs text-slate-500">Ligar, desligar, teto do mês, telefones de teste e o calendário das aulas ficam em <b>IA e ajustes › Cadência e aulas</b>.</p>
  </div>;
}

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "—");
/** Resultado de cada trilha nos últimos 60 dias: quem entrou, respondeu, falou por telefone, marcou, comprou, e o custo. */
function Resultados({ r, nomes }: { r: Resultado[]; nomes: Record<Trilha, string> }) {
  const cats = Object.keys(r[0]?.saidas || {});
  return <section className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
    <div className="border-b border-slate-100 px-4 py-3"><h3 className="text-sm font-bold text-slate-900">Resultados (leads que entraram nos últimos 60 dias)</h3><p className="text-xs text-slate-500">Respondeu = falou com a IA pelo WhatsApp pelo menos uma vez. Custo = templates reais × R$ por envio.</p></div>
    <table className="w-full text-sm"><thead><tr className="border-b border-slate-100 text-left text-xs text-slate-500"><th className="px-4 py-2">Trilha</th><th className="px-2 py-2 text-right">Entraram</th><th className="px-2 py-2 text-right">Na trilha</th><th className="px-2 py-2 text-right">Conversando</th><th className="px-2 py-2 text-right">Respondeu</th>{cats.map((c) => <th key={c} className="px-2 py-2 text-right">{c}</th>)}<th className="px-2 py-2 text-right">Custo</th><th className="px-2 py-2 text-right">Custo por resposta</th></tr></thead>
      <tbody>{r.map((x) => <tr key={x.trilha} className="border-b border-slate-50"><td className="px-4 py-2 font-bold text-slate-900">{nomes[x.trilha]}</td><td className="px-2 py-2 text-right tabular-nums">{x.entraram}</td><td className="px-2 py-2 text-right tabular-nums">{x.naTrilha}</td><td className="px-2 py-2 text-right tabular-nums">{x.conversando}</td><td className="px-2 py-2 text-right tabular-nums">{x.respondeu} <span className="text-xs text-slate-400">{pct(x.respondeu, x.entraram)}</span></td>{cats.map((c) => <td key={c} className="px-2 py-2 text-right tabular-nums">{x.saidas[c] || 0}</td>)}<td className="px-2 py-2 text-right tabular-nums">{brl(x.custo)}</td><td className="px-2 py-2 text-right tabular-nums">{x.respondeu ? brl(x.custo / x.respondeu) : "—"}</td></tr>)}</tbody></table>
  </section>;
}

function Estado({ d, ativos }: { d: Resp; ativos: number }) {
  const c = d.cfg;
  const tom = !c.ativa ? "border-slate-200 bg-slate-50 text-slate-700" : c.modo === "simulacao" ? "border-amber-200 bg-amber-50 text-amber-900" : "border-emerald-200 bg-emerald-50 text-emerald-900";
  return <div className={cn("rounded-lg border p-4 text-sm", tom)}>
    <div className="font-bold">{!c.ativa ? "Trilhas desligadas: nenhum lead entra" : c.modo === "simulacao" ? "Trilhas em simulação: os leads entram e o painel registra o que mandaria, sem enviar nada" : "Trilhas enviando de verdade pelo DataCrazy"}</div>
    <div className="mt-1 text-xs">
      {c.ativa && (c.soTelefones.length ? `Só entram os telefones de teste (${c.soTelefones.join(", ")}).` : "Todo lead novo entra.")} {ativos} lead{ativos === 1 ? "" : "s"} na trilha agora.
      {" "}Passos do D1 em diante saem a partir das {c.janela} ({c.dias.map((x) => DIAS[x]).join(", ")}); a mensagem do D0 sai na hora.
    </div>
    <div className="mt-1 text-xs">Gasto do mês com templates reais: <b>{(d.gasto?.gasto ?? 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</b> de {c.orcamentoMes.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 })} ({d.gasto?.envios ?? 0} envio{d.gasto?.envios === 1 ? "" : "s"} a {c.custo.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}). Ao chegar no teto, nada mais sai até o mês virar; você recebe aviso no WhatsApp com 80% e 100%.</div>
    <div className="mt-1 text-xs">Grupo da comunidade: {!d.grupo ? "ainda não conferido" : d.grupo.erro ? `não deu para conferir (${d.grupo.erro}). Quem entrar no grupo não sai sozinho da trilha.` : `${d.grupo.telefones} participante${d.grupo.telefones === 1 ? "" : "s"} conferido${d.grupo.telefones === 1 ? "" : "s"} às ${quando(d.grupo.at)}${d.grupo.semTelefone ? ` (${d.grupo.semTelefone} sem número visível)` : ""}. Quem entrar sai da trilha.`}</div>
  </div>;
}

function Coluna({ t, d, leads }: { t: Trilha; d: Resp; leads: Lead[] }) {
  const passos = d.passos.filter((p) => p.trilha === t && p.dia >= 0);
  const noPasso = (cod: string) => leads.filter((l) => l.proximo_cod === cod && !l.pausado_em).length;
  const pausados = leads.filter((l) => l.pausado_em).length;
  return <section className="rounded-lg border border-slate-200 bg-white p-4">
    <div className="flex items-baseline justify-between"><h3 className="text-base font-extrabold text-slate-900">{d.nomes[t]}</h3><span className="text-sm font-bold tabular-nums text-slate-500">{leads.length}</span></div>
    <p className="mt-0.5 text-xs text-slate-500">{QUEM[t]}</p>
    <ol className="mt-3 space-y-1.5">{passos.map((p) => { const n = noPasso(p.cod); return <li key={p.cod} className="grid grid-cols-[3rem_minmax(0,1fr)_auto] items-start gap-2 text-xs">
      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-center font-bold text-slate-700">{p.cod}</span>
      <span><span className="font-bold text-slate-800">D{p.dia}</span> · {p.titulo}<span className="block font-mono text-[10px] text-slate-400">{p.tpl}</span></span>
      <span className={cn("rounded-full px-2 py-0.5 font-bold tabular-nums", n ? "bg-blue-100 text-blue-800" : "text-slate-300")} title="Leads esperando este passo">{n}</span></li>; })}</ol>
    {pausados > 0 && <p className="mt-2 text-[11px] font-bold text-blue-800">{pausados} pausado{pausados > 1 ? "s" : ""} em conversa com a IA</p>}
    {t === "comunidade" && <p className="mt-2 text-[11px] text-slate-500">Mais o convite da aula (A1), toda quarta às 12:30, até 2 vezes.</p>}
  </section>;
}

function Lista({ leads, d, isAdmin, saiu }: { leads: Lead[]; d: Resp; isAdmin: boolean; saiu: boolean }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  const titulo = useMemo(() => Object.fromEntries([...d.passos, ...(d.passosIg || [])].map((p) => [p.cod, p.titulo])), [d.passos, d.passosIg]);
  if (!leads.length) return <p className="px-4 py-6 text-sm text-slate-500">{saiu ? "Ninguém saiu nos últimos 30 dias." : "Nenhum lead na trilha agora."}</p>;
  const tirar = async (l: Lead) => {
    const motivo = window.prompt(`Tirar ${l.nome || "o lead"} da trilha. Motivo (ex.: falei com ele por telefone):`, "falou com o time por telefone");
    if (motivo == null) return;
    setBusy(l.lead_id);
    try { await apiPost(`/api/comercial/sdr/trilhas/${l.lead_id}/tirar`, { motivo }); toast.success("Tirado da trilha."); await qc.invalidateQueries({ queryKey: ["sdr-trilhas"] }); }
    catch (e: any) { toast.error(e?.message || "Não foi possível tirar."); } finally { setBusy(null); }
  };
  return <div className="overflow-x-auto"><table className="w-full text-sm">
    <thead><tr className="border-b border-slate-100 text-left text-xs text-slate-500"><th className="px-4 py-2">Lead</th><th className="px-2 py-2">Trilha</th><th className="px-2 py-2">Quiz</th><th className="px-2 py-2">Já recebeu</th><th className="px-2 py-2">{saiu ? "Saiu" : "Próximo"}</th>{isAdmin && !saiu && <th />}</tr></thead>
    <tbody>{leads.map((l) => { const env = (l.enviados || []); return <tr key={l.lead_id} className="border-b border-slate-50 align-top">
      <td className="px-4 py-2"><div className="font-bold text-slate-900">{l.nome || "Sem nome"}</div><div className="text-xs text-slate-500">entrou {quando(l.entrou_em)}</div></td>
      <td className="px-2 py-2 text-xs font-bold text-slate-700">{d.nomes[l.trilha]}{l.origem === "instagram" && <span title={`Pegou material no Instagram${l.material ? ` (${l.material})` : ""}: começa pelo material e os toques saem a cada 2 dias.`} className="ml-1 rounded bg-pink-50 px-1.5 py-0.5 text-[10px] font-bold text-pink-700">Instagram</span>}</td>
      <td className="px-2 py-2 text-xs text-slate-600">{l.faturamento || "faturamento em branco"}{l.ads ? <span className="block text-slate-400">ads: {l.ads}</span> : null}</td>
      <td className="px-2 py-2 text-xs">{env.length ? <div className="flex flex-wrap gap-1">{env.map((e, i) => <span key={i} title={`${titulo[e.cod] || e.cod} · ${quando(e.at)}${e.erro ? ` · não saiu: ${e.erro}` : ""}`} className={cn("rounded px-1.5 py-0.5 font-bold", e.pulado ? "bg-slate-100 text-slate-400 line-through" : e.erro ? "bg-red-50 text-red-700" : e.modo === "simulacao" ? "bg-amber-50 text-amber-800" : "bg-emerald-50 text-emerald-800")}>{e.cod}</span>)}</div> : <span className="text-slate-400">nada ainda</span>}</td>
      <td className="px-2 py-2 text-xs">{saiu ? <><div className="font-bold text-slate-800">{l.motivo_saida}</div><div className="text-slate-500">{quando(l.saiu_em)}</div></> : l.pausado_em ? <><div className="font-bold text-blue-800">Pausado: em conversa com a IA</div><div className="text-slate-500">desde {quando(l.pausado_em)} · volta se ele sumir 3 dias úteis</div></> : l.proximo_cod ? <><div className="font-bold text-slate-800">{l.proximo_cod} · {titulo[l.proximo_cod]}</div><div className="text-slate-500">{quando(l.proximo_em)}</div></> : <span className="text-slate-500">só o convite da aula</span>}</td>
      {isAdmin && !saiu && <td className="px-2 py-2"><Button size="sm" variant="outline" disabled={busy === l.lead_id} onClick={() => tirar(l)}>Tirar</Button></td>}
    </tr>; })}</tbody>
  </table>
  <p className="px-4 py-2 text-[11px] text-slate-500">Cores: amarelo = simulado (não saiu de verdade) · verde = enviado · vermelho = não saiu (passe o mouse para ver o motivo) · cinza riscado = pulado (lead antigo).</p></div>;
}

export function Controles({ cfg, isAdmin }: { cfg: Cfg; isAdmin: boolean }) {
  const qc = useQueryClient();
  const [f, setF] = useState<Cfg>(cfg);
  const [tels, setTels] = useState(cfg.soTelefones.join(", "));
  const [salvando, setSalvando] = useState(false);
  const salvar = async (p: Partial<Cfg>) => {
    const lista = tels.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean);
    if (!lista.length && (p.ativa ?? cfg.ativa) && !window.confirm("A lista de telefones de teste está vazia: TODO lead novo vai entrar nas trilhas. Confirmar?")) return;
    setSalvando(true);
    try { const r: any = await apiPost("/api/comercial/sdr/trilhas/config", { ...f, soTelefones: tels.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean), ...p }); setF(r.cfg); setTels(r.cfg.soTelefones.join(", ")); toast.success("Trilhas salvas."); await qc.invalidateQueries({ queryKey: ["sdr-trilhas"] }); }
    catch (e: any) { toast.error(e?.message || "Não foi possível salvar."); } finally { setSalvando(false); }
  };
  const antigos = async () => {
    setSalvando(true);
    try {
      const p: any = await apiPost("/api/comercial/sdr/trilhas/antigos?previa=1", { dias: 21 });
      if (!p.total) { toast.info(p.motivo ? `Nada a fazer: ${p.motivo}.` : "Nenhum lead antigo para colocar."); return; }
      const ok = window.confirm(`${p.total} lead(s) entram agora: Publicidade ${p.porTrilha.publicidade}, Comunidade ${p.porTrilha.comunidade}, Curso ${p.porTrilha.curso}.\n\n${p.nomes.join(", ")}${p.total > p.nomes.length ? "…" : ""}\n\nConfirmar?`);
      if (!ok) return;
      const r: any = await apiPost("/api/comercial/sdr/trilhas/antigos", { dias: 21 });
      toast.success(`${r.total} lead(s) colocados nas trilhas.`); await qc.invalidateQueries({ queryKey: ["sdr-trilhas"] });
    } catch (e: any) { toast.error(e?.message || "Não foi possível."); } finally { setSalvando(false); }
  };
  const lab = "flex flex-col gap-1 text-xs font-bold text-slate-600";
  const R = ({ t, a }: { t: string; a: string }) => <span className="flex items-center gap-1">{t}<Ajuda titulo={t}>{a}</Ajuda></span>;
  return <section className="space-y-4 rounded-lg border border-slate-200 bg-white p-4">
    <div><h3 className="text-sm font-bold text-slate-900">Cadência (trilhas de templates)</h3>
      <p className="text-xs text-slate-500">Mensagens aprovadas (templates) que saem pelo DataCrazy para quem ainda não está conversando. Quando o lead responde, a cadência pausa e a IA conversa.{!isAdmin && " Só administrador muda."}</p></div>
    <div className="flex flex-wrap items-center gap-2">
      <span className={cn("rounded-full px-3 py-1 text-xs font-bold", !cfg.ativa ? "bg-slate-200 text-slate-700" : cfg.modo === "real" ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-900")}>{!cfg.ativa ? "Desligada" : cfg.modo === "real" ? "Enviando de verdade" : "Simulação"}</span>
      <Button size="sm" disabled={!isAdmin || salvando} variant={cfg.ativa ? "outline" : "default"} onClick={() => salvar({ ativa: !cfg.ativa })}>{cfg.ativa ? "Desligar trilhas" : "Ligar trilhas"}</Button>
      <Button size="sm" disabled={!isAdmin || salvando} variant="outline" onClick={() => salvar({ modo: cfg.modo === "real" ? "simulacao" : "real" })}>{cfg.modo === "real" ? "Voltar para simulação" : "Passar para envio real"}</Button>
      <Ajuda titulo="Ligar, desligar e simulação">Desligada: nenhum lead novo entra. Simulação: os leads entram e o painel registra o que mandaria, sem enviar. Envio real: os templates saem de verdade e custam por envio.</Ajuda>
    </div>
    <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
      <label className={lab}><R t="Passos saem a partir de" a="Hora em que os passos do D1 em diante começam a sair (segunda a sexta). A boas-vindas (D0) sai na hora em que o lead chega." /><input className={cn(inp, "w-full")} disabled={!isAdmin} value={f.janela} onChange={(e) => setF({ ...f, janela: e.target.value })} placeholder="10:00" /></label>
      <label className={lab}><R t="Teto do mês (R$)" a="Quanto a cadência pode gastar com templates no mês. Ao bater, nada mais sai até o mês virar. Você recebe aviso no WhatsApp com 80% e 100%." /><input type="number" min={0} className={cn(inp, "w-full")} disabled={!isAdmin} value={f.orcamentoMes} onChange={(e) => setF({ ...f, orcamentoMes: Number(e.target.value) })} /></label>
      <label className={lab}><R t="Horário padrão da aula" a="Usado no convite da aula (A1) quando a semana não tem aula cadastrada no calendário abaixo." /><input className={cn(inp, "w-full")} disabled={!isAdmin} value={f.aulaHora} onChange={(e) => setF({ ...f, aulaHora: e.target.value })} placeholder="20h" /></label>
      <label className={lab}><R t="Só estes telefones entram (teste)" a="Com algum telefone aqui, SÓ esses números entram nas trilhas (para testar). Vazio = todo lead novo entra. Separe por vírgula." /><input className={cn(inp, "w-full")} disabled={!isAdmin} value={tels} onChange={(e) => setTels(e.target.value)} placeholder="vazio = todo lead novo" /></label>
    </div>
    <Button size="sm" disabled={!isAdmin || salvando} onClick={() => salvar({})}>Salvar ajustes da cadência</Button>
    <div className="border-t border-slate-100 pt-3">
      <div className="flex items-center gap-1 text-xs font-bold text-slate-600">Leads antigos sem cadência<Ajuda titulo="Leads antigos">Coloca nas trilhas os leads dos últimos 21 dias que chegaram antes das trilhas existirem. Publicidade começa na dica (P2), sem boas-vindas. Fica de fora quem tem Não contatar, ligação marcada, já está numa trilha ou falou com a gente nas últimas 72 h. Antes de colocar, mostra quem entra e pede confirmação.</Ajuda></div>
      <Button size="sm" variant="outline" className="mt-2" disabled={!isAdmin || salvando || !cfg.ativa} onClick={antigos}>Colocar leads dos últimos 21 dias</Button>
    </div>
  </section>;
}
