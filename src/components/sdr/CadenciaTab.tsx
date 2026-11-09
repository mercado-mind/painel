import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api";
import { Ajuda } from "@/components/sdr/Ajuda";
import { cn } from "@/lib/utils";
import { useFicha } from "@/components/sdr/LeadFicha";

type Item = { leadId: string; name: string; revenue?: string | null; phone?: string | null; entrouEm: string; respondeu?: boolean };
type Res = { entraram: number; responderam: number; agendaram: number; vendas: number; valor: number; respostasPorDia: number[]; leads: { leadId: string; name: string; entrouEm: string; ativo: boolean; respondeu: boolean; agendou: boolean; venda: number }[] };
type Resp = { items: Item[]; molho: number; revisar: number; resultado?: Res };
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "–");

/** Os 7 passos, exatamente como estão no fluxo do DataCrazy (templates aprovados pelo Meta). */
const PASSOS: { d: number; nome: string; quando: string; tpl: string; texto: string; botoes: string; depois: string }[] = [
  { d: 1, nome: "Tentei te ligar", quando: "24 h depois de entrar na cadência", tpl: "mm_cadencia_d1_v1", texto: "“Tentei te ligar agora há pouco… qual horário fica melhor?”", botoes: "Pode ligar agora · Mais tarde hoje · Amanhã cedo", depois: "O lead escolhe o horário e o painel cria a ligação na Agenda." },
  { d: 2, nome: "Vídeo do perfil", quando: "+24 h", tpl: "mm_cadencia_d2_v1", texto: "“Saiu um vídeo novo no perfil do Kaue… dá uma olhada e me conta.”", botoes: "Já vi, gostei · Pode me ligar", depois: "Se responder “já vi”, Henrique comenta o vídeo e propõe a ligação." },
  { d: 3, nome: "Caso de cliente", quando: "+24 h", tpl: "mm_cadencia_d3_v1", texto: "“Separei um caso de cliente que lembra o seu momento… quer que eu explique?”", botoes: "Quero saber · Pode me ligar", depois: "Quem pede o caso recebe a explicação e o convite para ligar." },
  { d: 4, nome: "Dica de preço e frete", quando: "+24 h", tpl: "mm_cadencia_d4_v1", texto: "“Antes de investir em anúncios, confira preço e frete… posso olhar na sua conta, sem custo.”", botoes: "Quero a análise gratuita · Pode ligar", depois: "“Análise” leva ao agendamento da reunião por Google Meet." },
  { d: 5, nome: "Aula da comunidade", quando: "+24 h", tpl: "mm_cadencia_d5_vespera_v2", texto: "“Amanhã, quinta às 14h, tem aula aberta na comunidade… quer o acesso?”", botoes: "Quero o acesso · Pode me ligar", depois: "Entra no funil da comunidade (o texto fala de quinta: ver aviso abaixo)." },
  { d: 6, nome: "Análise gratuita", quando: "+24 h", tpl: "mm_cadencia_d6_v1", texto: "“A análise gratuita da sua conta continua disponível… reservo um horário?”", botoes: "Quero a análise · Agora não", depois: "“Quero a análise” pergunta o período e agenda." },
  { d: 7, nome: "Último convite", quando: "+24 h", tpl: "mm_cadencia_d7_v2", texto: "“Não consegui falar contigo nesses dias… faço uma análise gratuita por Google Meet.”", botoes: "Quero a análise · Agora não", depois: "Sem resposta: tag “De molho 15d”; depois de 15 dias volta para o Henrique decidir." },
];

const dia = (iso: string, now = Date.now()) => Math.max(1, Math.min(8, Math.floor((now - Date.parse(iso)) / 86_400_000) + 1));

export function CadenciaTab() {
  const q = useQuery<Resp>({ queryKey: ["sdr-cadencia"], queryFn: () => apiRequest("/api/comercial/sdr/cadencia", { noCache: true }) as Promise<Resp>, refetchInterval: 60_000, retry: false, refetchOnWindowFocus: false });
  const abrirFicha = useFicha();
  const items = q.data?.items || [];
  const porDia = (n: number) => items.filter((i) => Math.min(dia(i.entrouEm), 7) === n);
  const hoje = items.filter((i) => dia(i.entrouEm) >= 2 && dia(i.entrouEm) <= 8);
  return <div className="space-y-5">
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <div className="flex items-center gap-1.5"><h2 className="text-base font-extrabold text-slate-900">Cadência de 7 dias</h2>
        <Ajuda titulo="Como funciona">
          <p>Quando o Henrique liga e o lead não atende, ele coloca a tag <b>Cadência D1-D7 ativa</b>. O CRM manda sozinho uma mensagem por dia, durante 7 dias.</p>
          <p>Se o lead responde, a conversa aparece em <b>Em contato</b> e o Henrique assume. Sem resposta até o D7, o lead descansa 15 dias.</p>
        </Ajuda></div>
      <div className="mt-3 grid grid-cols-3 gap-3 text-center">
        {[["Na cadência", items.length], ["De molho (15 dias)", q.data?.molho ?? 0], ["Para revisar", q.data?.revisar ?? 0]].map(([t, n]) => <div key={String(t)} className="rounded-md bg-slate-50 py-2"><div className="text-2xl font-extrabold tabular-nums text-slate-900">{q.isLoading ? "…" : n}</div><div className="text-xs text-slate-500">{t}</div></div>)}
      </div>
      {q.isError && <p className="mt-2 text-xs text-red-600">Não consegui ler a cadência agora. Tente de novo em instantes.</p>}
    </div>


    <Resultados r={q.data?.resultado} />
    <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-[13px] text-amber-900">
      <b>Estado:</b> fluxo montado no CRM e <b>ainda desligado</b>. Os 10 templates estão aprovados. Nada é enviado até você ligar o fluxo no DataCrazy.
      <br /><b>Atenção:</b> o D5 fala “amanhã, quinta”. Como o fluxo é por dias corridos, só acerta se o D5 cair numa quarta. Sugestão: trocar para uma frase sem dia da semana antes de ligar.
    </div>

    <ol className="space-y-2">
      {PASSOS.map((p) => { const n = porDia(p.d); return <li key={p.d} className="rounded-lg border border-slate-200 bg-white p-3.5">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-700 text-sm font-extrabold text-white">D{p.d}</div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5"><span className="font-bold text-slate-900">{p.nome}</span><span className="text-xs text-slate-500">{p.quando}</span><span className="rounded bg-emerald-50 px-1.5 text-[11px] font-semibold text-emerald-700">aprovado</span>
              <span className={cn("ml-auto rounded-full px-2 py-0.5 text-xs font-bold", n.length ? "bg-blue-100 text-blue-800" : "bg-slate-100 text-slate-400")}>{n.length} lead{n.length === 1 ? "" : "s"}</span></div>
            <p className="mt-1 text-[13px] text-slate-700">{p.texto}</p>
            <p className="mt-0.5 text-xs text-slate-500">Botões: {p.botoes}</p>
            <p className="mt-0.5 text-xs text-slate-500">Se responder: {p.depois}</p>
            {n.length > 0 && <div className="mt-2 flex flex-wrap gap-1.5">{n.map((i) => <button key={i.leadId} onClick={() => abrirFicha({ id: i.leadId, name: i.name })} className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-semibold text-slate-700 hover:border-blue-300">{i.name}</button>)}</div>}
          </div>
        </div></li>; })}
    </ol>

    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <h3 className="text-sm font-extrabold text-slate-900">Lista do dia do Henrique</h3>
      {hoje.length === 0 ? <p className="mt-1 text-sm text-slate-500">Ninguém precisa de atenção hoje. A cadência manda sozinha; ele só age quando alguém responde.</p>
        : <ul className="mt-2 divide-y divide-slate-100">{hoje.map((i) => <li key={i.leadId} className="flex items-center justify-between py-1.5 text-sm"><button onClick={() => abrirFicha({ id: i.leadId, name: i.name })} className="font-semibold text-slate-800 hover:underline">{i.name}</button><span className="text-xs text-slate-500">hoje recebe o D{Math.min(dia(i.entrouEm), 7)}</span></li>)}</ul>}
    </div>
  </div>;
}

function Resultados({ r }: { r?: Res }) {
  const max = Math.max(1, ...(r?.respostasPorDia || [0]));
  return <div className="rounded-lg border border-slate-200 bg-white p-4">
    <div className="flex items-center gap-1.5"><h3 className="text-sm font-extrabold text-slate-900">Resultado da cadência</h3>
      <Ajuda titulo="De onde vêm esses números">
        <p>Contamos a partir do dia em que o lead entrou na cadência. <b>Respondeu</b> = mandou qualquer mensagem depois disso (a mensagem automática do sistema não conta). <b>Agendou</b> = virou uma ligação na Agenda. <b>Venda</b> = negócio ganho depois da entrada.</p>
        <p>Leads que já estavam na cadência antes desta tela contam a partir do primeiro dia em que o painel os viu.</p>
      </Ajuda></div>
    {!r || r.entraram === 0 ? <p className="mt-1 text-sm text-slate-500">Ainda sem dados: os números aparecem quando os primeiros leads entrarem na cadência.</p> : <>
      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[["Entraram", r.entraram, ""], ["Responderam", r.responderam, pct(r.responderam, r.entraram)], ["Agendaram ligação", r.agendaram, pct(r.agendaram, r.entraram)], ["Vendas", r.vendas, r.valor ? r.valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 }) : pct(r.vendas, r.entraram)]].map(([t, n, sub]) =>
          <div key={String(t)} className="rounded-md bg-slate-50 p-2.5 text-center"><div className="text-2xl font-extrabold tabular-nums text-slate-900">{n}</div><div className="text-xs text-slate-500">{t}</div>{sub ? <div className="text-xs font-bold text-blue-700">{sub}</div> : null}</div>)}
      </div>
      <p className="mt-4 text-xs font-bold text-slate-600">Em que dia da cadência o lead respondeu</p>
      <div className="mt-1 flex items-end gap-2">{r.respostasPorDia.map((n, i) => <div key={i} className="flex flex-1 flex-col items-center gap-1">
        <span className="text-xs font-bold tabular-nums text-slate-700">{n}</span>
        <div className="w-full rounded-t bg-blue-600" style={{ height: `${Math.max(3, (n / max) * 64)}px`, opacity: n ? 1 : 0.2 }} />
        <span className="text-[11px] text-slate-500">D{i + 1}</span></div>)}</div>
      <p className="mt-1 text-[11px] text-slate-400">Cada coluna é o dia (24 h a partir da entrada) em que a primeira resposta chegou.</p>
    </>}
  </div>;
}
