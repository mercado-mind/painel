import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiPost, apiPut, apiRequest } from "@/lib/api";
import { Ajuda } from "@/components/sdr/Ajuda";
import { cn } from "@/lib/utils";
import { useFicha } from "@/components/sdr/LeadFicha";

type Item = { leadId: string; name: string; revenue?: string | null; phone?: string | null; entrouEm: string; respondeu?: boolean };
type LeadRes = { leadId: string; name: string; entrouEm: string; ativo: boolean; respondeu: boolean; respondeuEm: string | null; agendou: boolean; venda: number; lote: string | null; envios: number };
type Res = { entraram: number; responderam: number; agendaram: number; vendas: number; valor: number; respostasPorDia: number[]; leads: LeadRes[]; envios: number; enviosMes: number; custoUnit: number; custoMes: number; orcamento: number; porLote: { lote: string; entraram: number; responderam: number; agendaram: number }[] };
type Cfg = { modo: "simulacao" | "real"; janelas: string[]; dias: number[]; teto: number; custo: number; orcamento: number; aula: boolean; idadeMaxDias: number };
type Lote = { chave?: string; at: string; janela: string; modo: string; manual: boolean; candidatos: number; entraram: { id: string; name: string }[]; saidas: { id: string; name: string; motivo: string }[]; fora: Record<string, number>; aviso?: string };
type Robo = { at: string | null; modo: string | null; gravacao: boolean; idadeMin: number | null; vivo: boolean };
type CfgResp = { robo?: Robo; cfg: Cfg; gravacaoLigada: boolean; proxima: { dia: string; hora: string; emMin: number } | null; lotes: Lote[]; convites?: { at: string; leadId: string; name: string; modo: string }[] };
type HojeP = { lotes: { janela: string; rodou: boolean; qtd: number; perdeu?: boolean }[]; passos: { passo: string; total: number; enviados: number }[]; porPasso: { passo: string; leads: number }[]; ativos: number; lista?: { id: string; name: string; passo: string; proximo: string | null; proximoEm: string | null }[]; novos?: { id: string; name: string; janela: string }[] };
type Previa = { robo?: Robo; custo?: number; aptos?: number; modo?: string; gravacaoLigada?: boolean; hoje?: HojeP; total: number; entram: { id: string; name: string }[]; esperam: number; fora: Record<string, number>; teto: number; proxima: { dia: string; hora: string; emMin: number } | null };
type Resp = { items: Item[]; molho: number; revisar: number; resultado?: Res };
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "–");

/* Textos reais dos templates aprovados na Meta (conta BM 01, lidos em 24/11). "tpl" = o que o fluxo ativo do DataCrazy usa hoje;
   "nova" = versão aprovada que ainda não foi colocada no fluxo. */
const PASSOS: { d: number; nome: string; quando: string; tpl: string; texto: string; botoes: string; depois: string; nova?: { tpl: string; texto: string } }[] = [
  { d: 1, nome: "Primeiro lembrete", quando: "24 h depois de entrar na cadência", tpl: "mm_cadencia_d1_v1", texto: "“Oi {nome}, aqui é o Henrique, da Mercado Mind. Tentei te ligar agora há pouco e não consegui falar contigo. Qual horário fica melhor pra eu te ligar?”", botoes: "Pode ligar agora · Mais tarde hoje · Amanhã cedo", depois: "O lead escolhe o horário e a ligação entra na Agenda.",
    nova: { tpl: "mm_cadencia_d1_v2", texto: "“Oi {nome}, aqui é o Henrique, da Mercado Mind. Ontem tentei falar contigo por telefone e não consegui. Qual horário fica melhor pra eu te ligar?”" } },
  { d: 2, nome: "Vídeo de cliente", quando: "+24 h", tpl: "mm_cadencia_d2_v1", texto: "“Oi {nome}, tudo bem? Saiu um vídeo novo no perfil do Kaue que tem tudo a ver com quem vende no Mercado Livre: a história de um cliente que passou a vender mais no Mercado Livre (youtube.com/shorts/U3bsq3-VpnY)…”", botoes: "Já vi, gostei · Pode me ligar", depois: "Pergunta quando fica melhor para ligar.",
    nova: { tpl: "mm_cadencia_d2_v2", texto: "“Oi {nome}, tudo bem? Separei um vídeo curto de um cliente nosso, vendedor de Mercado Livre, contando como foi trabalhar com a gente: {link}…”" } },
  { d: 3, nome: "Caso de cliente", quando: "+24 h", tpl: "mm_cadencia_d3_v1", texto: "“Oi {nome}, separei um caso de cliente que lembra bem o seu momento: o Lucas conta em vídeo como foi trabalhar com a gente (youtube.com/shorts/XCIls9hgqj8). Quer que eu te explique como foi?”", botoes: "Quero saber · Pode me ligar", depois: "Pergunta quando fica melhor para ligar." },
  { d: 4, nome: "Dica de preço e frete", quando: "+24 h", tpl: "mm_cadencia_d4_v1", texto: "“Oi {nome}, uma dica rápida pra quem vende no Mercado Livre: antes de investir mais em anúncios, confira se preço e frete estão competitivos nos seus produtos mais vendidos… Posso olhar isso na sua conta, sem custo.”", botoes: "Quero a análise gratuita · Pode ligar", depois: "“Análise” leva ao agendamento por Google Meet." },
  { d: 5, nome: "Dia sem mensagem do fluxo", quando: "+24 h (silêncio)", tpl: "—", texto: "A aula da comunidade é fixa na quinta, então o convite não entra neste dia. Ele sai uma vez por lead, na quarta às 12:30 (mm_cadencia_d5_vespera_v2), se o lead ainda estiver na cadência e não tiver respondido.", botoes: "—", depois: "—" },
  { d: 6, nome: "Análise gratuita", quando: "+24 h", tpl: "mm_cadencia_d6_v1", texto: "“Oi {nome}, passando só pra lembrar: a análise gratuita da sua conta do Mercado Livre continua disponível. É uma conversa rápida por Google Meet… Quer que eu reserve um horário?”", botoes: "Quero a análise · Agora não", depois: "“Quero a análise” pergunta o período e agenda." },
  { d: 7, nome: "Último convite", quando: "+24 h", tpl: "mm_cadencia_d7_v2", texto: "“Oi {nome}, não consegui falar contigo nesses dias, então deixo um convite: faço uma análise gratuita da sua conta do Mercado Livre por Google Meet…”", botoes: "Quero a análise · Agora não", depois: "Sem resposta: tag “De molho 15d”; depois de 15 dias o lead vai para revisão." },
];

const dia = (iso: string, now = Date.now()) => Math.max(1, Math.floor((now - Date.parse(iso)) / 86_400_000) + 1);
const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 2 });
const DOW = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const quando = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
const emTxt = (m: number) => (m < 60 ? `em ${m} min` : m < 1440 ? `em ${Math.round(m / 60)} h` : `em ${Math.round(m / 1440)} d`);
const SUBS: [string, string][] = [["geral", "Visão geral"], ["resultados", "Resultados"], ["robo", "Robô e lotes"], ["guia", "Como usar"]];

function Kpi({ t, n, sub, tom }: { t: string; n: React.ReactNode; sub?: React.ReactNode; tom?: string }) {
  return <div className="rounded-md bg-slate-50 p-2.5 text-center"><div className={cn("text-2xl font-extrabold tabular-nums", tom || "text-slate-900")}>{n}</div><div className="text-xs text-slate-500">{t}</div>{sub ? <div className="text-xs font-bold text-blue-700">{sub}</div> : null}</div>;
}

export function CadenciaTab({ isAdmin = false }: { isAdmin?: boolean }) {
  const [sub, setSub] = useState("geral");
  const q = useQuery<Resp>({ queryKey: ["sdr-cadencia"], queryFn: () => apiRequest("/api/comercial/sdr/cadencia", { noCache: true }) as Promise<Resp>, refetchInterval: 60_000, retry: false, refetchOnWindowFocus: false });
  const c = useQuery<CfgResp>({ queryKey: ["sdr-cadencia-cfg"], queryFn: () => apiRequest("/api/comercial/sdr/cadencia/config", { noCache: true }) as Promise<CfgResp>, refetchInterval: 60_000, retry: false, refetchOnWindowFocus: false });
  return <div className="space-y-4">
    <Estado cfg={c.data} q={q.data} />
    <div role="tablist" className="flex gap-1 overflow-x-auto border-b border-slate-200">
      {SUBS.map(([k, t]) => <button key={k} role="tab" aria-selected={sub === k} onClick={() => setSub(k)} className={cn("whitespace-nowrap border-b-2 px-3 py-2 text-sm font-bold", sub === k ? "border-blue-700 text-slate-900" : "border-transparent text-slate-500 hover:text-slate-700")}>{t}</button>)}
    </div>
    {sub === "geral" && <Geral q={q.data} loading={q.isLoading} erro={q.isError} />}
    {sub === "resultados" && <Resultados r={q.data?.resultado} />}
    {sub === "robo" && <Robo c={c.data} isAdmin={isAdmin} />}
    {sub === "guia" && <Guia />}
  </div>;
}

/** Faixa de estado: o que está ligado e o que não está, sem o Kaue precisar adivinhar. */
/** Liga e desliga a cadência num clique. "Desligada" = simulação: o robô calcula, mas nenhum lead entra e nada é enviado. */
function BotaoCadencia({ isAdmin }: { isAdmin: boolean }) {
  const qc = useQueryClient();
  const c = useQuery<CfgResp>({ queryKey: ["sdr-cadencia-cfg"], queryFn: () => apiRequest("/api/comercial/sdr/cadencia/config", { noCache: true }) as Promise<CfgResp>, retry: false, refetchOnWindowFocus: false });
  const [salvando, setSalvando] = useState(false);
  if (!c.data) return null;
  const ligada = c.data.cfg.modo === "real";
  const trocar = async () => {
    const vai = ligada ? "simulacao" : "real";
    if (vai === "real" && !window.confirm("Ligar a cadência? A partir do próximo lote, os leads entram e recebem as mensagens de verdade pelo DataCrazy.")) return;
    setSalvando(true);
    try { await apiPut("/api/comercial/sdr/cadencia/config", { modo: vai }); await qc.invalidateQueries({ queryKey: ["sdr-cadencia-cfg"] }); await qc.invalidateQueries({ queryKey: ["sdr-cadencia-previa"] }); toast.success(vai === "real" ? "Cadência ligada." : "Cadência desligada: nada é enviado."); }
    catch (e: any) { toast.error(e?.message || "Não foi possível mudar."); } finally { setSalvando(false); }
  };
  return <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3">
    <div className="min-w-0 flex-1"><b className="text-sm text-slate-900">Cadência: {ligada ? "Ligada" : "Desligada"}</b>
      <p className="text-xs text-slate-500">{ligada ? "Nos horários dos lotes, os leads entram e recebem as mensagens de verdade." : "Nenhum lead entra e nada é enviado. Os números abaixo são só a simulação."}</p></div>
    <Button size="sm" variant={ligada ? "outline" : "default"} disabled={!isAdmin || salvando} onClick={trocar}>{salvando ? <Loader2 className="h-4 w-4 animate-spin" /> : ligada ? "Desligar" : "Ligar"}</Button>
    {!isAdmin && <span className="text-xs text-amber-700">Só administrador liga ou desliga.</span>}
  </div>;
}

export function HojeCard({ isAdmin = false }: { isAdmin?: boolean }) {
  const p = useQuery<Previa>({ queryKey: ["sdr-cadencia-previa"], queryFn: () => apiRequest("/api/comercial/sdr/cadencia/previa", { noCache: true }) as Promise<Previa>, refetchInterval: 60_000, retry: false, refetchOnWindowFocus: false });
  const d = p.data, h = d?.hoje;
  if (!d || !h) return <div className="space-y-3"><BotaoCadencia isAdmin={isAdmin} /><div className="rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-500">{p.isError ? "Não foi possível montar a visão de hoje." : "Calculando os disparos de hoje…"}</div></div>;
  const d1 = h.lotes.reduce((a, l) => a + l.qtd, 0), d1Fal = h.lotes.filter((l) => !l.rodou).reduce((a, l) => a + l.qtd, 0);
  const outros = h.passos.slice(1), outrosTot = outros.reduce((a, x) => a + x.total, 0), outrosEnv = outros.reduce((a, x) => a + x.enviados, 0);
  const total = d1 + outrosTot, feitos = (d1 - d1Fal) + outrosEnv;
  const r = d.robo;
  // Estado de verdade = o que o robô de fundo informou nos últimos 12 min (a API não enxerga as variáveis do robô).
  const estado: "real" | "sim" | "sem_sinal" = !r?.vivo ? "sem_sinal" : r.modo === "real" && r.gravacao ? "real" : "sim";
  const custoHoje = (d.custo ?? 0) * total;
  const sim = estado !== "real";
  return <div className="space-y-3"><BotaoCadencia isAdmin={isAdmin} /><div className="rounded-lg border-2 border-blue-200 bg-white p-4">
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
      <h2 className="text-base font-extrabold text-slate-900">Disparos de hoje</h2>
      <span className={cn("rounded-full px-2 py-0.5 text-xs font-bold", estado === "real" ? "bg-emerald-100 text-emerald-800" : estado === "sim" ? "bg-amber-100 text-amber-800" : "bg-red-100 text-red-800")}>{estado === "real" ? "REAL: os disparos saem de verdade" : estado === "sim" ? "SIMULAÇÃO: o robô não grava nada" : "Robô sem sinal"}</span>
      {d.proxima && <span className="text-xs text-slate-600">Próximo lote: <b>{d.proxima.dia === new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" }) ? "hoje" : d.proxima.dia.split("-").reverse().slice(0, 2).join("/")} às {d.proxima.hora}</b></span>}
    </div>
    <p className="mt-1 text-xs text-slate-600">{estado === "real" ? `O robô confirmou às ${r!.at ? hm(r!.at) : "?"} que está em modo real e gravando no CRM. Cada lead que entra recebe a mensagem do fluxo no DataCrazy e é contado aqui. Custo estimado de hoje: ${custoHoje.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}.` : estado === "sim" ? "O robô respondeu, mas está em simulação (modo ou gravação desligados no servidor dele): nenhum lead entra e nada é enviado." : `O robô da cadência roda no servidor a cada 5 minutos, em dias úteis das 7h às 20h, e a cada rodada deixa um sinal de vida. O último sinal foi ${r?.at ? `às ${hm(r.at)}` : "nunca"}${r?.idadeMin != null ? ` (há ${r.idadeMin} min)` : ""}. Sem sinal recente, o servidor do robô está parado ou com erro, e os números abaixo são só a previsão.`}</p>
    <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
      <Kpi t={sim ? "Disparos hoje (simulação)" : "Disparos hoje (total)"} n={total} sub={sim ? "nenhuma mensagem saiu de verdade" : `${feitos} já foram · ${total - feitos} faltam`} />
      <Kpi t="Novos (D1)" n={d1} sub={`${d1Fal} ainda vão entrar`} />
      <Kpi t="Continuação (D2 a D7)" n={outrosTot} sub={`${outrosEnv} já enviados`} />
      <Kpi t="Aptos esperando" n={d.aptos ?? 0} sub={`teto ${d.teto} por lote`} />
    </div>
    <div className="mt-3 grid gap-3 lg:grid-cols-2">
      <div><div className="mb-1 text-xs font-bold text-slate-600">Lotes de entrada hoje</div>
        {h.lotes.length ? <ul className="space-y-1 text-sm">{h.lotes.map((l) => <li key={l.janela} className="flex justify-between rounded bg-slate-50 px-2 py-1"><span className="font-bold">{l.janela}</span><span>{l.perdeu ? "janela passou sem lote" : l.rodou ? (sim ? `${l.qtd} simulados (ninguém recebeu)` : `${l.qtd} entraram`) : sim ? `${l.qtd} seriam simulados` : `${l.qtd} vão entrar`}</span></li>)}</ul> : <p className="text-sm text-slate-500">Hoje não tem lote (fora dos dias configurados).</p>}
        {Object.keys(d.fora).length > 0 && <div className="mt-2 text-xs text-slate-500">Fora do lote: {Object.entries(d.fora).map(([k, v]) => `${v} ${k}`).join(" · ")}</div>}
      </div>
      <div><div className="mb-1 text-xs font-bold text-slate-600">Em cada grupo (quem está na cadência: {h.ativos})</div>
        <div className="grid grid-cols-6 gap-1 text-center">{h.passos.map((x, i) => <div key={x.passo} className="rounded bg-slate-50 p-1.5"><div className="text-xs font-bold text-slate-500">{x.passo}</div><div className="text-lg font-extrabold tabular-nums">{h.porPasso[i].leads}</div><div className="text-[11px] text-blue-700">{i === 0 ? "" : `hoje ${x.total}`}</div></div>)}</div>
        <div className="mt-1 text-[11px] text-slate-500">Número grande = leads naquele passo agora. “hoje” = mensagens do fluxo que saem hoje (todas, sem tirar quem responder).</div>
      </div>
    </div>
    <ListaPorGrupo h={h} />
  </div></div>;
}
const hm = (iso: string) => new Date(iso).toLocaleString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
const diaTxt = (iso: string) => { const t = new Date(iso).toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" }), h = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" }); return t === h ? "hoje" : new Date(iso).toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" }); };
/** Quem está em cada grupo (D1 a D7) e a que horas sai o próximo disparo de cada lead. */
function ListaPorGrupo({ h }: { h: HojeP }) {
  const abrirFicha = useFicha();
  const lista = h.lista || [], novos = h.novos || [];
  const grupos: { k: string; titulo: string; linhas: { id: string; name: string; txt: string }[] }[] = [];
  if (novos.length) {
    const porJ = new Map<string, typeof novos>(); for (const n of novos) porJ.set(n.janela, [...(porJ.get(n.janela) || []), n]);
    for (const [j, ns] of porJ) grupos.push({ k: `novo${j}`, titulo: `Entram hoje às ${j} (D1)`, linhas: ns.map((n) => ({ id: n.id, name: n.name, txt: `D1 sai hoje ~${j}` })) });
  }
  for (const passo of ["D1", "D2", "D3", "D4", "D6", "D7"]) {
    const ls = lista.filter((l) => l.passo === passo);
    if (ls.length) grupos.push({ k: passo, titulo: `Já estão no ${passo}`, linhas: ls.map((l) => ({ id: l.id, name: l.name, txt: l.proximo && l.proximoEm ? `${l.proximo} sai ${diaTxt(l.proximoEm)} ${hm(l.proximoEm)}` : "fim da cadência (sem mais disparos)" })) });
  }
  if (!grupos.length) return null;
  return <div className="mt-4 space-y-1">
    <div className="text-xs font-bold text-slate-600">Quem está em cada grupo e quando sai o próximo disparo</div>
    {grupos.map((g) => <details key={g.k} className="rounded border border-slate-200 bg-slate-50">
      <summary className="cursor-pointer px-2 py-1.5 text-sm font-bold text-slate-800">{g.titulo} <span className="font-normal text-slate-500">· {g.linhas.length}</span></summary>
      <ul className="max-h-60 divide-y divide-slate-200 overflow-y-auto bg-white text-sm">{g.linhas.map((l) => <li key={l.id} className="flex items-center justify-between gap-2 px-2 py-1"><button type="button" onClick={() => abrirFicha({ id: l.id, name: l.name })} className="truncate text-left font-semibold text-blue-700 hover:underline">{l.name}</button><span className="shrink-0 text-xs text-slate-600">{l.txt}</span></li>)}</ul>
    </details>)}
  </div>;
}

function Estado({ cfg, q }: { cfg?: CfgResp; q?: Resp }) {
  if (!cfg) return null;
  const real = cfg.cfg.modo === "real";
  const prox = cfg.proxima;
  const itens: [string, string, "ok" | "aviso" | "off"][] = [
    ["Robô de lotes", !cfg.robo?.vivo ? `sem sinal ${cfg.robo?.idadeMin != null ? `há ${cfg.robo.idadeMin} min` : "do robô ainda"}` : real && cfg.robo.gravacao ? "ligado e gravando no CRM (confirmado pelo robô)" : "o robô está em simulação", cfg.robo?.vivo && real && cfg.robo.gravacao ? "ok" : "aviso"],
    ["Mensagens automáticas", "saem pelos fluxos D1–D7 do DataCrazy (ativos desde 08/11); o painel não consegue ler se estão ligados agora", "off"],
    ["Próximo lote", prox ? `${DOW[new Date(prox.dia + "T12:00:00Z").getUTCDay()]} ${prox.hora} (${emTxt(prox.emMin)})` : "nenhuma janela configurada", "ok"],
  ];
  return <div className="grid gap-2 rounded-lg border border-slate-200 bg-white p-3 sm:grid-cols-3">
    {itens.map(([t, v, st]) => <div key={t} className="flex items-start gap-2"><span className={cn("mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full", st === "ok" ? "bg-emerald-500" : st === "aviso" ? "bg-amber-500" : "bg-slate-300")} /><div><div className="text-xs font-bold text-slate-500">{t}</div><div className="text-[13px] text-slate-800">{v}</div></div></div>)}
  </div>;
}

function Geral({ q, loading, erro }: { q?: Resp; loading: boolean; erro: boolean }) {
  const abrirFicha = useFicha();
  const items = q?.items || [];
  const porDia = (n: number) => items.filter((i) => Math.min(dia(i.entrouEm), 7) === n);
  return <div className="space-y-4">
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <div className="flex items-center gap-1.5"><h2 className="text-base font-extrabold text-slate-900">Cadência de 7 dias</h2>
        <Ajuda titulo="Como funciona">
          <p>Lead que não respondeu ao primeiro contato entra na cadência <b>em lotes, nos horários configurados</b>. O CRM manda uma mensagem por dia, durante 7 dias, sempre no mesmo horário do lote.</p>
          <p>Se o lead responde, a IA assume a conversa (veja em <b>Conversas</b>) e o robô tira o lead da cadência. Sem resposta até o D7, ele descansa 15 dias.</p>
        </Ajuda></div>
      <div className="mt-3 grid grid-cols-3 gap-3">
        <Kpi t="Na cadência agora" n={loading ? "…" : items.length} />
        <Kpi t="De molho (15 dias)" n={loading ? "…" : q?.molho ?? 0} />
        <Kpi t="Para revisar" n={loading ? "…" : q?.revisar ?? 0} sub={q?.revisar ? "decidir se voltam" : undefined} tom={q?.revisar ? "text-amber-700" : undefined} />
      </div>
      {erro && <p className="mt-2 text-xs text-red-600">Não consegui ler a cadência agora. Tente de novo em instantes.</p>}
    </div>
    <ol className="space-y-2">
      {PASSOS.map((p) => { const n = porDia(p.d); return <li key={p.d} className="rounded-lg border border-slate-200 bg-white p-3.5">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-700 text-sm font-extrabold text-white">D{p.d}</div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5"><span className="font-bold text-slate-900">{p.nome}</span><span className="text-xs text-slate-500">{p.quando}</span>{p.d === 5 ? <span className="rounded bg-slate-100 px-1.5 text-[11px] font-semibold text-slate-600">convite na quarta</span> : <span className="rounded bg-emerald-50 px-1.5 text-[11px] font-semibold text-emerald-700">aprovado</span>}
              <span className={cn("ml-auto rounded-full px-2 py-0.5 text-xs font-bold", n.length ? "bg-blue-100 text-blue-800" : "bg-slate-100 text-slate-400")}>{n.length} lead{n.length === 1 ? "" : "s"}</span></div>
            <p className="mt-1 text-[13px] text-slate-700">{p.texto}</p>
            {p.tpl !== "—" && <p className="mt-0.5 text-[11px] text-slate-400">Template em uso no fluxo: {p.tpl}</p>}
            {p.nova && <p className="mt-1 rounded bg-amber-50 px-2 py-1 text-xs text-amber-900"><b>Versão nova aprovada e ainda fora do fluxo:</b> {p.nova.tpl} · {p.nova.texto}</p>}
            <p className="mt-0.5 text-xs text-slate-500">Botões: {p.botoes}</p>
            <p className="mt-0.5 text-xs text-slate-500">Se responder: {p.depois}</p>
            {n.length > 0 && <details className="mt-2"><summary className="cursor-pointer text-xs font-semibold text-blue-700">Ver os {n.length} leads</summary><div className="mt-1.5 flex flex-wrap gap-1.5">{n.map((i) => <button key={i.leadId} onClick={() => abrirFicha({ id: i.leadId, name: i.name })} className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-semibold text-slate-700 hover:border-blue-300">{i.name}</button>)}</div></details>}
          </div>
        </div></li>; })}
    </ol>
  </div>;
}

function Resultados({ r }: { r?: Res }) {
  const abrirFicha = useFicha();
  const max = Math.max(1, ...(r?.respostasPorDia || [0]));
  if (!r || r.entraram === 0) return <div className="rounded-lg border border-slate-200 bg-white p-4"><h3 className="text-sm font-extrabold text-slate-900">Resultado da cadência</h3><p className="mt-1 text-sm text-slate-500">Ainda sem dados: os números aparecem quando os primeiros leads entrarem na cadência.</p></div>;
  const usado = r.orcamento ? Math.min(100, (r.custoMes / r.orcamento) * 100) : 0;
  return <div className="space-y-4">
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <div className="flex items-center gap-1.5"><h3 className="text-sm font-extrabold text-slate-900">Funil da cadência</h3>
        <Ajuda titulo="De onde vêm esses números">
          <p>Contamos a partir do dia em que o lead entrou. <b>Respondeu</b> = mandou mensagem depois disso (a automática do sistema não conta). <b>Agendou</b> = virou ligação na Agenda. <b>Venda</b> = negócio ganho depois da entrada.</p>
          <p>Leads que já estavam na cadência antes do robô contam a partir do primeiro dia em que o painel os viu.</p>
        </Ajuda></div>
      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Kpi t="Entraram" n={r.entraram} />
        <Kpi t="Responderam" n={r.responderam} sub={pct(r.responderam, r.entraram)} />
        <Kpi t="Agendaram ligação" n={r.agendaram} sub={pct(r.agendaram, r.entraram)} />
        <Kpi t="Vendas" n={r.vendas} sub={r.valor ? brl(r.valor) : pct(r.vendas, r.entraram)} />
      </div>
      <p className="mt-4 text-xs font-bold text-slate-600">Em que dia da cadência o lead respondeu</p>
      <div className="mt-1 flex items-end gap-2">{r.respostasPorDia.map((n, i) => <div key={i} className="flex flex-1 flex-col items-center gap-1">
        <span className="text-xs font-bold tabular-nums text-slate-700">{n}</span>
        <div className="w-full rounded-t bg-blue-600" style={{ height: `${Math.max(3, (n / max) * 64)}px`, opacity: n ? 1 : 0.2 }} />
        <span className="text-[11px] text-slate-500">D{i + 1}</span></div>)}</div>
      <p className="mt-1 text-[11px] text-slate-400">Cada coluna é o dia (24 h a partir da entrada) em que a primeira resposta chegou. Coluna alta = mensagem que funciona; coluna zerada = candidata a trocar.</p>
    </div>

    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <div className="flex items-center gap-1.5"><h3 className="text-sm font-extrabold text-slate-900">Custo dos templates</h3>
        <Ajuda titulo="Como estimamos"><p>Cada mensagem da cadência é um template de marketing pago pelo Meta. Contamos 1 por dia de cadência por lead, até 7, parando no dia da resposta, e multiplicamos pelo custo unitário das Configurações (ajuste ao valor da sua fatura).</p><p>É estimativa: o valor real vem na cobrança do Meta.</p></Ajuda></div>
      <div className="mt-3 grid grid-cols-3 gap-3">
        <Kpi t="Mensagens estimadas (mês)" n={r.enviosMes} />
        <Kpi t="Custo estimado (mês)" n={brl(r.custoMes)} sub={`${brl(r.custoUnit)} cada`} />
        <Kpi t="Custo por resposta" n={r.responderam ? brl((r.envios * r.custoUnit) / r.responderam) : "–"} />
      </div>
      <div className="mt-3"><div className="flex justify-between text-xs text-slate-500"><span>Orçamento do mês</span><span>{brl(r.custoMes)} de {brl(r.orcamento)}</span></div>
        <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100"><div className={cn("h-full rounded-full", usado > 85 ? "bg-red-500" : usado > 60 ? "bg-amber-500" : "bg-emerald-500")} style={{ width: `${usado}%` }} /></div></div>
    </div>

    {r.porLote.length > 0 && <div className="rounded-lg border border-slate-200 bg-white p-4">
      <div className="flex items-center gap-1.5"><h3 className="text-sm font-extrabold text-slate-900">Qual lote funciona melhor</h3><Ajuda titulo="Para que serve"><p>Compara o horário de entrada: se o lote das 10h responde mais que o das 15h, mude as janelas na aba “Robô e lotes”.</p></Ajuda></div>
      <table className="mt-2 w-full text-sm"><thead><tr className="text-left text-xs text-slate-500"><th className="py-1">Lote</th><th>Entraram</th><th>Responderam</th><th>Agendaram</th></tr></thead>
        <tbody>{r.porLote.map((l) => <tr key={l.lote} className="border-t border-slate-100"><td className="py-1 font-semibold text-slate-800">{l.lote}</td><td>{l.entraram}</td><td>{l.responderam} <span className="text-xs text-slate-400">{pct(l.responderam, l.entraram)}</span></td><td>{l.agendaram} <span className="text-xs text-slate-400">{pct(l.agendaram, l.entraram)}</span></td></tr>)}</tbody></table>
    </div>}

    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <details><summary className="cursor-pointer text-sm font-extrabold text-slate-900">Lead por lead ({r.leads.length})</summary>
      <ul className="mt-2 divide-y divide-slate-100">{[...r.leads].sort((a, b) => b.entrouEm.localeCompare(a.entrouEm)).slice(0, 60).map((l) => <li key={l.leadId} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 py-1.5 text-sm">
        <button onClick={() => abrirFicha({ id: l.leadId, name: l.name })} className="font-semibold text-slate-800 hover:underline">{l.name}</button>
        <span className="text-xs text-slate-500">entrou {quando(l.entrouEm)} · {l.envios} msg</span>
        <span className="ml-auto flex gap-1.5 text-[11px] font-bold">
          {l.venda > 0 && <span className="rounded bg-emerald-600 px-1.5 text-white">venda</span>}
          {l.agendou && <span className="rounded bg-emerald-100 px-1.5 text-emerald-800">ligação marcada</span>}
          {l.respondeu ? <span className="rounded bg-blue-100 px-1.5 text-blue-800">respondeu</span> : <span className="rounded bg-slate-100 px-1.5 text-slate-500">{l.ativo ? "sem resposta" : "saiu"}</span>}
        </span></li>)}</ul></details>
    </div>
  </div>;
}

const DIAS_TXT = [0, 1, 2, 3, 4, 5, 6];
function Robo({ c, isAdmin }: { c?: CfgResp; isAdmin: boolean }) {
  const qc = useQueryClient();
  const [rascunho, setRascunho] = useState<Cfg | null>(null);
  const [busy, setBusy] = useState(false);
  const [novaJanela, setNovaJanela] = useState("");
  const cfg = rascunho || c?.cfg;
  const previa = useQuery<Previa>({ queryKey: ["sdr-cadencia-previa"], queryFn: () => apiRequest("/api/comercial/sdr/cadencia/previa", { noCache: true }) as Promise<Previa>, refetchInterval: 60_000, retry: false, refetchOnWindowFocus: false });
  if (!c || !cfg) return <p className="text-sm text-slate-500">Carregando…</p>;
  const mexeu = !!rascunho && JSON.stringify(rascunho) !== JSON.stringify(c.cfg);
  const set = (p: Partial<Cfg>) => setRascunho({ ...cfg, ...p });
  const salvar = async () => {
    setBusy(true);
    try { await apiPut("/api/comercial/sdr/cadencia/config", rascunho); setRascunho(null); await qc.invalidateQueries({ queryKey: ["sdr-cadencia-cfg"] }); await qc.invalidateQueries({ queryKey: ["sdr-cadencia-previa"] }); toast.success("Configuração salva."); }
    catch (e: any) { toast.error(e?.message || "Não foi possível salvar."); } finally { setBusy(false); }
  };
  const simular = async () => {
    setBusy(true);
    try { const r: any = await apiPost("/api/comercial/sdr/cadencia/simular", {}); toast.success(r?.resumo || "Simulação feita."); await qc.invalidateQueries({ queryKey: ["sdr-cadencia-cfg"] }); }
    catch (e: any) { toast.error(e?.message || "Não foi possível simular."); } finally { setBusy(false); }
  };
  const inp = "h-8 rounded border border-slate-300 px-2 text-sm";
  return <div className="space-y-4">
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <div className="flex items-center gap-1.5"><h3 className="text-sm font-extrabold text-slate-900">Configuração do robô</h3>
        <Ajuda titulo="O que o robô faz"><p>Nos horários abaixo (dias úteis), ele pega os leads que estão na etapa <b>D1</b> do funil (não responderam ao primeiro contato), confere as regras de proteção e coloca a tag da cadência, até o teto do lote.</p><p>Em <b>simulação</b> ele só registra o que faria. Só vira real quando você muda o modo e o servidor tem a gravação no CRM ligada.</p></Ajuda></div>
      {!isAdmin && <p className="mt-1 text-xs text-amber-700">Só administrador altera. Você pode ver a configuração.</p>}
      <div className="mt-3 space-y-3 text-sm">
        <div><div className="mb-1 flex items-center gap-1 text-xs font-bold text-slate-600">Modo<Ajuda titulo="Simulação x real"><p><b>Simulação</b> (recomendado até testar): nada é gravado, o painel só mostra quem entraria.</p><p><b>Real</b>: coloca a tag nos leads do lote. O fluxo no DataCrazy só dispara se estiver ligado.</p></Ajuda></div>
          <div className="inline-flex overflow-hidden rounded-md border border-slate-300">{(["simulacao", "real"] as const).map((m) => <button key={m} disabled={!isAdmin} onClick={() => set({ modo: m })} className={cn("px-3 py-1.5 text-sm font-bold", cfg.modo === m ? (m === "real" ? "bg-red-600 text-white" : "bg-blue-700 text-white") : "bg-white text-slate-600")}>{m === "simulacao" ? "Simulação" : "Real"}</button>)}</div>
          {cfg.modo === "real" && !c.robo?.gravacao && <p className="mt-1 text-xs text-amber-700">A gravação no CRM está desligada no servidor: mesmo em “Real” o robô só simula.</p>}</div>
        <div><div className="mb-1 flex items-center gap-1 text-xs font-bold text-slate-600">Horários de entrada<Ajuda titulo="Janelas"><p>A cada horário o robô roda um lote. Como cada passo espera 24 h, as mensagens daquele lote sempre saem nesse mesmo horário. Escolha os horários em que seus leads mais respondem.</p></Ajuda></div>
          <div className="flex flex-wrap items-center gap-1.5">{cfg.janelas.map((j) => <span key={j} className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-sm font-semibold">{j}{isAdmin && cfg.janelas.length > 1 && <button aria-label={`Remover ${j}`} onClick={() => set({ janelas: cfg.janelas.filter((x) => x !== j) })} className="text-slate-400 hover:text-red-600">×</button>}</span>)}
            {isAdmin && cfg.janelas.length < 4 && <><input type="time" value={novaJanela} onChange={(e) => setNovaJanela(e.target.value)} className={inp} /><Button size="sm" variant="outline" disabled={!novaJanela} onClick={() => { if (!cfg.janelas.includes(novaJanela)) set({ janelas: [...cfg.janelas, novaJanela].sort() }); setNovaJanela(""); }}>Adicionar</Button></>}</div></div>
        <div><div className="mb-1 text-xs font-bold text-slate-600">Dias de entrada</div>
          <div className="flex gap-1">{DIAS_TXT.map((n) => <button key={n} disabled={!isAdmin} onClick={() => set({ dias: cfg.dias.includes(n) ? cfg.dias.filter((x) => x !== n) : [...cfg.dias, n].sort() })} className={cn("h-8 w-11 rounded border text-xs font-bold", cfg.dias.includes(n) ? "border-blue-700 bg-blue-700 text-white" : "border-slate-300 bg-white text-slate-500")}>{DOW[n]}</button>)}</div></div>
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" disabled={!isAdmin} checked={cfg.aula} onChange={(e) => set({ aula: e.target.checked })} className="mt-1" />
          <span><b className="text-slate-800">Convite da aula de quinta (quarta às 12:30)</b><Ajuda titulo="Convite da aula"><p>Uma vez por lead, na quarta às 12:30, quem está na cadência e ainda não respondeu recebe o convite da aula de quinta. Esse é o único dia em que um lead pode receber duas mensagens (o passo da cadência e o convite). Desmarque se quiser manter uma só por dia.</p></Ajuda></span></label>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <label className="text-xs font-bold text-slate-600"><span className="flex items-center gap-1">Idade máx. na etapa D1 (dias)<Ajuda titulo="Por que limitar a idade"><p>O robô pega primeiro os leads mais novos da etapa D1 e ignora os que estão parados há mais que isso. Os mais antigos ficam para o Henrique ligar antes.</p></Ajuda></span><input type="number" min={1} max={60} disabled={!isAdmin} value={cfg.idadeMaxDias ?? 7} onChange={(e) => set({ idadeMaxDias: Number(e.target.value) })} className={cn(inp, "mt-1 w-full")} /></label>
          <label className="text-xs font-bold text-slate-600"><span className="flex items-center gap-1">Teto por lote<Ajuda titulo="Por que limitar"><p>Máximo de leads que entram em cada lote. Protege a qualidade do número no Meta e o seu orçamento. Comece baixo (15) e suba se as respostas forem boas.</p></Ajuda></span><input type="number" min={1} max={60} disabled={!isAdmin} value={cfg.teto} onChange={(e) => set({ teto: Number(e.target.value) })} className={cn(inp, "mt-1 w-full")} /></label>
          <label className="text-xs font-bold text-slate-600"><span className="flex items-center gap-1">Custo por mensagem (R$)<Ajuda titulo="Custo"><p>Valor de um template de marketing na sua fatura do Meta. Usado só para estimar o custo na aba Resultados.</p></Ajuda></span><input type="number" step="0.01" min={0} disabled={!isAdmin} value={cfg.custo} onChange={(e) => set({ custo: Number(e.target.value) })} className={cn(inp, "mt-1 w-full")} /></label>
          <label className="text-xs font-bold text-slate-600"><span className="flex items-center gap-1">Orçamento do mês (R$)</span><input type="number" min={0} disabled={!isAdmin} value={cfg.orcamento} onChange={(e) => set({ orcamento: Number(e.target.value) })} className={cn(inp, "mt-1 w-full")} /></label>
        </div>
        {isAdmin && <div className="flex gap-2"><Button size="sm" disabled={!mexeu || busy} onClick={salvar}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Salvar"}</Button>{mexeu && <Button size="sm" variant="ghost" onClick={() => setRascunho(null)}>Descartar</Button>}</div>}
      </div>
    </div>

    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <div className="flex items-center gap-1.5"><h3 className="text-sm font-extrabold text-slate-900">Quem entraria no próximo lote</h3><Ajuda titulo="Pré-visualização"><p>Lista atual de quem passa em todas as regras. É só leitura: nada é gravado.</p></Ajuda></div>
      {previa.isLoading ? <p className="mt-1 text-sm text-slate-500">Calculando…</p> : previa.isError ? <p className="mt-1 text-sm text-red-600">Não consegui montar a pré-visualização.</p> : previa.data && <>
        <p className="mt-1 text-sm text-slate-700"><b>{previa.data.entram.length}</b> entram (teto {previa.data.teto}){previa.data.esperam ? <>, {previa.data.esperam} esperam o lote seguinte</> : null}. Na etapa D1 do funil há {previa.data.total}.</p>
        {previa.data.entram.length > 0 && <div className="mt-2 flex flex-wrap gap-1.5">{previa.data.entram.map((e) => <span key={e.id} className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">{e.name}</span>)}</div>}
        {Object.keys(previa.data.fora).length > 0 && <div className="mt-3"><p className="text-xs font-bold text-slate-600">Ficam de fora (e por quê)</p><ul className="mt-1 space-y-0.5 text-xs text-slate-600">{Object.entries(previa.data.fora).sort((a, b) => b[1] - a[1]).map(([k, v]) => <li key={k}><b className="tabular-nums">{v}</b> · {k}</li>)}</ul></div>}
      </>}
      {isAdmin && <div className="mt-3"><Button size="sm" variant="outline" disabled={busy} onClick={simular}>Simular um lote agora</Button><span className="ml-2 text-xs text-slate-500">Registra no histórico abaixo, sem gravar nada.</span></div>}
    </div>

    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <div className="flex items-center gap-1.5"><h3 className="text-sm font-extrabold text-slate-900">Histórico de lotes</h3><Ajuda titulo="O que aparece"><p>Cada vez que o robô roda (ou você simula) fica registrado: quem entrou, quem saiu e por quê. É a prova do que foi feito.</p></Ajuda></div>
      {c.lotes.length === 0 ? <p className="mt-1 text-sm text-slate-500">Nenhum lote ainda. O primeiro aparece na próxima janela.</p> : <ul className="mt-2 divide-y divide-slate-100">{c.lotes.map((l, i) => <li key={i} className="py-2 text-sm">
        <div className="flex flex-wrap items-center gap-2"><b className="text-slate-800">{quando(l.at)}</b><span className="text-xs text-slate-500">janela {l.janela}</span>
          <span className={cn("rounded px-1.5 text-[11px] font-bold", l.modo === "real" ? "bg-red-100 text-red-700" : "bg-slate-100 text-slate-600")}>{l.modo === "real" ? "real" : l.manual ? "simulação manual" : "simulação"}</span>
          <span className="text-xs text-slate-600">{l.entraram.length} entraram · {l.saidas.length} saíram · {l.candidatos} candidatos</span></div>
        {l.aviso && <p className="mt-0.5 text-xs text-amber-700">{l.aviso}</p>}
        {l.entraram.length > 0 && <p className="mt-0.5 text-xs text-slate-500">Entraram: {l.entraram.map((e) => e.name).join(", ")}</p>}
        {l.saidas.length > 0 && <p className="mt-0.5 text-xs text-slate-500">Saíram: {l.saidas.map((e) => `${e.name} (${e.motivo})`).join(", ")}</p>}
      </li>)}</ul>}
    </div>

    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <div className="flex items-center gap-1.5"><h3 className="text-sm font-extrabold text-slate-900">Convites da aula</h3><Ajuda titulo="O que aparece"><p>Quem recebeu (ou receberia, em simulação) o convite da aula de quinta. Cada lead só uma vez.</p></Ajuda></div>
      {!c.convites?.length ? <p className="mt-1 text-sm text-slate-500">Nenhum convite ainda. O primeiro sai na próxima quarta às 12:30.</p> : <ul className="mt-2 divide-y divide-slate-100 text-sm">{c.convites.map((v, i) => <li key={i} className="flex items-center justify-between py-1.5"><span className="font-semibold text-slate-800">{v.name}</span><span className="text-xs text-slate-500">{quando(v.at)} · {v.modo === "real" ? "real" : "simulação"}</span></li>)}</ul>}
    </div>
  </div>;
}

function Guia() {
  const Bloco = ({ t, children }: { t: string; children: React.ReactNode }) => <div className="rounded-lg border border-slate-200 bg-white p-4"><h3 className="text-sm font-extrabold text-slate-900">{t}</h3><div className="mt-1.5 space-y-1.5 text-[13px] leading-relaxed text-slate-700">{children}</div></div>;
  return <div className="space-y-3">
    <Bloco t="Como a cadência anda, em 4 passos">
      <ol className="list-decimal space-y-1 pl-5">
        <li><b>Lead novo chega:</b> liga na hora (aba Primeiro contato).</li>
        <li><b>Não atendeu:</b> registra “não atendeu”. No fim do dia o lead vai para a etapa D1.</li>
        <li><b>Nos horários dos lotes</b> o robô coloca o lead na cadência e o CRM manda a mensagem do dia. Ninguém precisa fazer nada aqui.</li>
        <li><b>Respondeu:</b> aparece em <b>Em contato</b>. Ele responde, liga ou agenda. O robô tira o lead da cadência sozinho.</li>
      </ol>
    </Bloco>
    <Bloco t="Como o lead recebe cada dia">
      <p>D1 pergunta o melhor horário para ligar; D2 vídeo; D3 caso de cliente; D4 dica de preço e frete; D5 sem envio no fluxo (o convite da aula sai na quarta às 12:30, uma vez por lead); D6 e D7 convite para a análise gratuita. Todos usam templates aprovados pelo Meta, com botões de resposta rápida.</p>
      <p>Cada resposta por botão já tem um caminho pronto no fluxo (agendar, ligar agora, mais tarde). Resposta escrita à mão é atendida pela IA e aparece em <b>Conversas</b>.</p>
    </Bloco>
    <Bloco t="Regras que protegem o número">
      <ul className="list-disc space-y-1 pl-5">
        <li>No máximo <b>1 mensagem por dia</b> por lead, e no máximo 7 no total.</li>
        <li>Entra em <b>lotes com teto</b>, em dias e horários definidos por você.</li>
        <li>Quem respondeu nas últimas 48 h, tem ligação marcada, é “Presencial 100k+” ou está como “Não contatar” <b>nunca entra</b>.</li>
        <li>Quem passou pela cadência não entra de novo; depois do D7 sem resposta descansa 15 dias e vai para revisão.</li>
        <li>O custo estimado aparece em Resultados, com a barra do orçamento do mês.</li>
      </ul>
    </Bloco>
    <Bloco t="O que cada indicador quer dizer">
      <ul className="list-disc space-y-1 pl-5">
        <li><b>Responderam %</b>: de quem entrou, quantos escreveram de volta. Meta inicial para acompanhar: acima de 15%.</li>
        <li><b>Dia da resposta</b>: mostra qual mensagem funciona. Se o D2 e o D3 não trazem ninguém, troque o conteúdo.</li>
        <li><b>Agendaram</b>: respostas que viraram ligação marcada. É o número que mais importa para a meta de reuniões.</li>
        <li><b>Custo por resposta</b>: quanto você gasta em templates para cada lead que volta a falar.</li>
      </ul>
    </Bloco>
    <Bloco t="Como ligar de verdade (com cuidado)">
      <ol className="list-decimal space-y-1 pl-5">
        <li>Deixe o robô em <b>Simulação</b> alguns dias e confira o histórico de lotes: os nomes que entrariam fazem sentido?</li>
        <li>Teste o fluxo no DataCrazy com um lead de teste.</li>
        <li>Ligue o fluxo no DataCrazy (botão Ativar) e, só então, mude o robô para <b>Real</b>.</li>
        <li>Acompanhe a primeira semana em Resultados e ajuste horários e teto.</li>
      </ol>
      <p className="text-amber-800">Para parar tudo: volte o robô para Simulação e desative o fluxo no DataCrazy.</p>
    </Bloco>
  </div>;
}
