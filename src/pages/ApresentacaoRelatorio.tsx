import { useEffect, useRef, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Printer } from "lucide-react";
import { apiRequest } from "@/lib/api";

/*
 * Apresentação semanal de Publicidade para o cliente (slides 16:9).
 * Tudo vem do relatório que o agente escreveu e dos números que ele usou: nada é inventado aqui.
 * "Baixar PDF" usa a impressão do navegador, um slide por página.
 */

type Semana = { ate: string; investimento_7d: number; receita_7d: number; roas_7d: number | null; vendas_7d: number; media_semanal_30d: { investimento: number; receita: number; roas: number | null; vendas: number } };
type Dados = {
  id: string; cliente: string; dia: string;
  insumos: {
    semana?: Semana; metas?: { investimento: number | null; roas: number | null } | null; postura?: string;
    mudancas?: { alvo: string; sugestao: string; porque: string }[]; tarefas?: { alvo: string; sugestao: string }[];
    pedidos_do_cliente?: { id: string; pedido: string }[]; fora_do_ads?: string[]; alinhar_com_cliente?: string | null;
    ritmo_mes?: { gasto_mes: number; projecao_mes: number; meta_investimento: number | null; pct_projecao: number | null } | null;
  };
  relatorio: { mensagem?: string; destaques?: string[]; depende_do_cliente?: string[]; estado?: string; leitura_cliente?: string[]; fora_do_ads_cliente?: { item: string; o_que_fazemos: string }[] };
  anuncios: { id: string; nome: string; campanha: string; investimento: number; receita: number; roas: number; vendas: number; curva: string | null }[];
  ficha: { perguntas: string[]; fora_do_ads: string[] } | null;
};

const W = 1280, H = 720;
const brl = (v: number | null | undefined, casas = 0) => v == null ? "—" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: casas, maximumFractionDigits: casas });
const n1 = (v: number | null | undefined) => v == null ? "—" : v.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const int = (v: number | null | undefined) => v == null ? "—" : Math.round(v).toLocaleString("pt-BR");
/** A nota interna de alinhamento vira texto para o cliente. */
const paraCliente = (t: string) => /Avisar o cliente/i.test(t)
  ? "Como o retorno ficou abaixo da meta e o investimento está acima do combinado, vamos ajustar as campanhas aos poucos para voltar ao valor acertado sem perder vendas. Seguimos acompanhando semana a semana."
  : t.replace(/\.?\s*Perguntar ao cliente se /i, ". Queremos confirmar com você se ").replace(/^O resultado/, "O resultado");
const corta = (t: string, n: number) => t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t;
const dataBR = (iso: string) => iso ? iso.slice(0, 10).split("-").reverse().join("/") : "";
const menos = (iso: string, d: number) => { const x = new Date(`${iso}T12:00:00Z`); x.setUTCDate(x.getUTCDate() - d); return x.toISOString().slice(0, 10); };

const NAVY = "#0B2545", AZUL = "#1D4ED8", CINZA = "#64748B", LINHA = "#E2E8F0", VERDE = "#047857", VERMELHO = "#B91C1C";

export default function ApresentacaoRelatorio() {
  const { id = "" } = useParams();
  const q = useQuery<Dados>({ queryKey: ["publicidade", "apresentacao", id], queryFn: () => apiRequest(`/api/agente-mm/relatorios/${id}/apresentacao`, { noCache: true }) as Promise<Dados>, retry: false });
  const box = useRef<HTMLDivElement>(null);
  const [escala, setEscala] = useState(1);
  useEffect(() => {
    const el = box.current; if (!el) return;
    const ro = new ResizeObserver(() => setEscala(Math.min(1, (el.clientWidth - 32) / W)));
    ro.observe(el); return () => ro.disconnect();
  }, [q.data]);
  if (q.isLoading) return <p className="p-10 text-sm text-slate-500">Montando a apresentação…</p>;
  if (q.error || !q.data) return <p className="p-10 text-sm text-amber-800">{(q.error as Error)?.message || "Relatório não encontrado."}</p>;
  const d = q.data, s = d.insumos.semana;
  const fim = s?.ate ? menos(s.ate, 1) : d.dia, inicio = menos(fim, 6);
  const periodo = `${dataBR(inicio)} a ${dataBR(fim)}`;
  const slides = [
    <Capa key="capa" cliente={d.cliente} periodo={periodo} />,
    s ? <Numeros key="num" s={s} periodo={periodo} metaRoas={d.insumos.metas?.roas ?? null} /> : null,
    <Meta key="meta" d={d} />,
    d.anuncios.length ? <Anuncios key="anu" a={d.anuncios} /> : null,
    (d.insumos.mudancas?.length || d.relatorio.destaques?.length) ? <Recomendacoes key="rec" d={d} /> : null,
    (d.relatorio.fora_do_ads_cliente?.length || d.insumos.tarefas?.length || d.insumos.fora_do_ads?.length) ? <ForaDoAds key="fora" d={d} /> : null,
    <Voce key="voce" d={d} />,
    <Fim key="fim" cliente={d.cliente} />,
  ].filter(Boolean) as JSX.Element[];
  return <div className="slides-root min-h-screen bg-slate-200 print:bg-white">
    <style>{`@page { size: ${W}px ${H}px; margin: 0 } @media print { body * { visibility: hidden } .slides-root, .slides-root * { visibility: visible } .slides-root { position: absolute; left: 0; top: 0; width: ${W}px } .nao-imprime { display: none !important } .slide-wrap { transform: none !important; height: ${H}px !important; margin: 0 !important; box-shadow: none !important; break-after: page } body { -webkit-print-color-adjust: exact; print-color-adjust: exact } }`}</style>
    <div className="nao-imprime sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-slate-300 bg-white px-5 py-3">
      <Link to="/publicidade/agente?aba=decisoes" className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-slate-900"><ArrowLeft className="h-4 w-4" />Voltar às decisões</Link>
      <p className="text-sm text-slate-500">{d.cliente} · {slides.length} slides · {d.relatorio.estado === "aprovado" ? "texto aprovado" : "rascunho"} · nada é enviado ao cliente</p>
      <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-sm font-semibold text-white"><Printer className="h-4 w-4" />Baixar PDF</button>
    </div>
    <div ref={box} className="mx-auto max-w-[1280px] px-4 py-6 print:p-0">
      {slides.map((sl, i) => <div key={i} className="slide-wrap mb-6 origin-top-left overflow-hidden bg-white shadow-lg print:mb-0" style={{ width: W, height: H, transform: `scale(${escala})`, marginBottom: `${24 - H * (1 - escala)}px` }}>
        <Moldura n={i + 1} total={slides.length} capa={i === 0 || i === slides.length - 1}>{sl}</Moldura>
      </div>)}
    </div>
  </div>;
}

function Moldura({ children, n, total, capa }: { children: React.ReactNode; n: number; total: number; capa: boolean }) {
  return <div className="relative h-full w-full" style={{ fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif", color: NAVY }}>
    {children}
    {!capa && <div className="absolute bottom-0 left-0 right-0 flex items-center justify-between px-16 pb-7 text-[13px]" style={{ color: CINZA }}>
      <span><b style={{ color: NAVY }}>Mercado</b><b style={{ color: AZUL }}>Mind</b> · Publicidade no Mercado Livre</span><span className="tabular-nums">{n} / {total}</span>
    </div>}
  </div>;
}

function Titulo({ sobre, t }: { sobre: string; t: string }) {
  return <div className="px-16 pt-14"><p className="text-[14px] font-semibold uppercase tracking-[0.14em]" style={{ color: AZUL }}>{sobre}</p><h2 className="mt-2 text-[40px] font-bold leading-tight">{t}</h2></div>;
}

function Capa({ cliente, periodo }: { cliente: string; periodo: string }) {
  return <div className="flex h-full flex-col justify-between p-16" style={{ background: `linear-gradient(135deg, ${NAVY} 0%, #12376B 100%)`, color: "white" }}>
    <p className="text-[22px] font-bold"><span>Mercado</span><span style={{ color: "#60A5FA" }}>Mind</span></p>
    <div>
      <p className="text-[16px] font-semibold uppercase tracking-[0.18em] text-blue-200">Relatório semanal de Publicidade</p>
      <h1 className="mt-4 text-[64px] font-bold leading-[1.05]">{cliente}</h1>
      <p className="mt-5 text-[24px] text-blue-100">Mercado Livre Ads · {periodo}</p>
    </div>
    <p className="text-[14px] text-blue-200">Acompanhamento semanal das campanhas, dos anúncios e do que influencia as vendas fora do Ads.</p>
  </div>;
}

function Numeros({ s, periodo, metaRoas }: { s: Semana; periodo: string; metaRoas: number | null }) {
  const m = s.media_semanal_30d;
  const cards: [string, string, string, number | null, number | null, boolean][] = [
    ["Investimento em Ads", brl(s.investimento_7d), brl(m.investimento), s.investimento_7d, m.investimento, false],
    ["Receita de Ads", brl(s.receita_7d), brl(m.receita), s.receita_7d, m.receita, true],
    ["ROAS", s.roas_7d == null ? "—" : `${n1(s.roas_7d)}x`, m.roas == null ? "—" : `${n1(m.roas)}x`, s.roas_7d, m.roas, true],
    ["Vendas pelo Ads", int(s.vendas_7d), int(m.vendas), s.vendas_7d, m.vendas, true],
  ];
  return <div>
    <Titulo sobre={`A semana em números · ${periodo}`} t="Como a publicidade foi nesta semana" />
    <div className="mt-10 grid grid-cols-4 gap-6 px-16">
      {cards.map(([t, v, med, a, b, altoBom]) => { const dv = a != null && b ? ((a - b) / Math.abs(b)) * 100 : null; const bom = dv == null || !altoBom ? null : dv >= 0;
        return <div key={t} className="rounded-2xl border p-6" style={{ borderColor: LINHA }}>
          <p className="text-[15px] font-semibold" style={{ color: CINZA }}>{t}</p>
          <p className="mt-3 text-[40px] font-bold tabular-nums leading-none">{v}</p>
          {dv != null && Math.abs(dv) >= 1 && <p className="mt-3 text-[16px] font-semibold" style={{ color: bom == null ? CINZA : bom ? VERDE : VERMELHO }}>{dv > 0 ? "▲" : "▼"} {Math.abs(dv).toFixed(0)}% {dv > 0 ? "acima" : "abaixo"} da média</p>}
          <p className="mt-2 text-[14px]" style={{ color: CINZA }}>média semanal dos últimos 30 dias: <b style={{ color: NAVY }}>{med}</b></p>
        </div>; })}
    </div>
    {metaRoas != null && s.roas_7d != null && <p className="mt-8 px-16 text-[18px]">A meta de retorno do mês é ROAS <b>{n1(metaRoas)}x</b>. Nesta semana ficamos em <b style={{ color: s.roas_7d >= metaRoas ? VERDE : VERMELHO }}>{n1(s.roas_7d)}x</b>, {s.roas_7d >= metaRoas ? "dentro da meta" : "abaixo da meta"}.</p>}
  </div>;
}

function Meta({ d }: { d: Dados }) {
  const r = d.insumos.ritmo_mes, meta = r?.meta_investimento ?? d.insumos.metas?.investimento ?? null;
  const pg = r && meta ? Math.min(100, (r.gasto_mes / meta) * 100) : 0, pp = r && meta ? Math.min(140, (r.projecao_mes / meta) * 100) : 0;
  return <div>
    <Titulo sobre="Investimento do mês" t={meta ? "Onde estamos em relação ao combinado" : "Investimento do mês"} />
    <div className="mt-12 px-16">
      {!meta ? <p className="text-[20px]" style={{ color: CINZA }}>Ainda não temos uma meta de investimento cadastrada para este mês. Vamos combinar o valor para acompanhar o ritmo semana a semana.</p>
        : !r ? <div className="grid grid-cols-2 gap-6"><Bloco t="Meta de investimento do mês" v={brl(meta)} /><Bloco t="Investido nesta semana" v={brl(d.insumos.semana?.investimento_7d)} /></div> : <>
        <div className="relative h-14 w-full overflow-hidden rounded-full" style={{ background: "#EEF2F7" }}>
          <div className="absolute left-0 top-0 h-full rounded-full" style={{ width: `${(pp / 140) * 100}%`, background: "#BFDBFE" }} />
          <div className="absolute left-0 top-0 h-full rounded-full" style={{ width: `${(pg / 140) * 100}%`, background: AZUL }} />
          <div className="absolute top-0 h-full w-[3px]" style={{ left: `${(100 / 140) * 100}%`, background: NAVY }} />
        </div>
        <div className="mt-3 flex justify-between text-[14px]" style={{ color: CINZA }}><span>início do mês</span><span style={{ marginLeft: `${(100 / 140) * 100 - 50}%` }}>meta {brl(meta)}</span><span /></div>
        <div className="mt-10 grid grid-cols-3 gap-6">
          <Bloco t="Investido até ontem" v={brl(r.gasto_mes)} />
          <Bloco t="Projeção para o mês no ritmo atual" v={brl(r.projecao_mes)} cor={r.pct_projecao != null && r.pct_projecao > 105 ? VERMELHO : NAVY} />
          <Bloco t="Meta combinada" v={brl(meta)} />
        </div>
      </>}
      {d.insumos.alinhar_com_cliente && <div className="mt-10 rounded-2xl border-l-[6px] p-6 text-[19px] leading-snug" style={{ borderColor: "#F59E0B", background: "#FFFBEB" }}>{paraCliente(d.insumos.alinhar_com_cliente)}</div>}
    </div>
  </div>;
}

function Bloco({ t, v, cor }: { t: string; v: string; cor?: string }) {
  return <div className="rounded-2xl border p-6" style={{ borderColor: LINHA }}><p className="text-[15px] font-semibold" style={{ color: CINZA }}>{t}</p><p className="mt-2 text-[34px] font-bold tabular-nums" style={{ color: cor || NAVY }}>{v}</p></div>;
}

function Anuncios({ a }: { a: Dados["anuncios"] }) {
  return <div>
    <Titulo sobre="Anúncios que mais venderam pelo Ads" t="Os destaques da semana" />
    <table className="mx-16 mt-8 w-[calc(100%-128px)] text-[16px]">
      <thead><tr className="text-left text-[13px] uppercase tracking-wide" style={{ color: CINZA }}><th className="pb-3 font-semibold">Anúncio</th><th className="pb-3 text-right font-semibold">Investimento</th><th className="pb-3 text-right font-semibold">Receita</th><th className="pb-3 text-right font-semibold">ROAS</th><th className="pb-3 text-right font-semibold">Vendas</th></tr></thead>
      <tbody>{a.map(x => <tr key={x.id} className="border-t" style={{ borderColor: LINHA }}>
        <td className="py-3 pr-4"><p className="font-semibold leading-tight">{x.nome.length > 62 ? `${x.nome.slice(0, 60)}…` : x.nome}</p><p className="text-[13px]" style={{ color: CINZA }}>{x.campanha}{x.curva ? ` · curva ${x.curva}` : ""}</p></td>
        <td className="py-3 text-right tabular-nums">{brl(x.investimento)}</td><td className="py-3 text-right font-semibold tabular-nums">{brl(x.receita)}</td>
        <td className="py-3 text-right tabular-nums">{n1(x.roas)}x</td><td className="py-3 text-right tabular-nums">{int(x.vendas)}</td>
      </tr>)}</tbody>
    </table>
  </div>;
}

function Recomendacoes({ d }: { d: Dados }) {
  const ms = (d.insumos.mudancas || []).slice(0, 5);
  const ds = (d.relatorio.leitura_cliente?.length ? d.relatorio.leitura_cliente : (d.relatorio.destaques || []).filter(x => !/conten[çc][ãa]o|r[ée]gua|postura|ACOS/i.test(x))).map(x => corta(x, 170));
  return <div>
    <Titulo sobre="O que vimos e o que recomendamos" t="Próximos ajustes nas campanhas" />
    <div className="mt-8 grid grid-cols-[1fr_1.5fr] gap-8 px-16">
      <div className="rounded-2xl p-6" style={{ background: "#F1F5F9" }}>
        <p className="text-[14px] font-semibold uppercase tracking-wide" style={{ color: AZUL }}>Leitura da semana</p>
        <ul className="mt-3 space-y-3 text-[17px] leading-snug">{ds.slice(0, 4).map((x, i) => <li key={i} className="flex gap-2"><span style={{ color: AZUL }}>●</span><span>{x}</span></li>)}</ul>
      </div>
      <div className="space-y-3">{ms.length ? ms.map((m, i) => <div key={i} className="rounded-xl border p-4" style={{ borderColor: LINHA }}>
        <p className="text-[16px] font-bold leading-tight">{m.alvo.length > 70 ? `${m.alvo.slice(0, 68)}…` : m.alvo}</p>
        <p className="mt-1 text-[15px] leading-snug" style={{ color: AZUL }}>{corta(m.sugestao, 150)}</p>
      </div>) : <p className="text-[18px]" style={{ color: CINZA }}>Nesta semana a recomendação é manter as campanhas como estão e acompanhar.</p>}</div>
    </div>
  </div>;
}

function ForaDoAds({ d }: { d: Dados }) {
  // Texto para o cliente (relatório novo); nos antigos, as tarefas sem os termos internos mais comuns.
  const limpa = (t: string) => t.replace(/^Manter[^.:]*?\be abrir tarefa (de|para)\s*/i, "Estamos tratando: ").replace(/\babrir tarefa (de|para)\s*/gi, "").replace(/\b(HOLD|stand by)\b/gi, "pausa");
  const ts = (d.relatorio.fora_do_ads_cliente?.length ? d.relatorio.fora_do_ads_cliente.map(x => ({ alvo: x.item, sugestao: x.o_que_fazemos })) : (d.insumos.tarefas || []).map(t => ({ ...t, sugestao: limpa(t.sugestao) }))).slice(0, 6);
  const fora = (d.insumos.fora_do_ads || []).slice(0, 4);
  return <div>
    <Titulo sobre="Além da publicidade" t="O que influencia as vendas fora do Ads" />
    <p className="mt-3 px-16 text-[17px]" style={{ color: CINZA }}>Preço, estoque, promoções e a experiência de compra pesam tanto quanto o lance. Estes são os pontos que estamos tratando.</p>
    <div className="mt-6 grid grid-cols-2 gap-4 px-16">
      {ts.map((t, i) => <div key={i} className="rounded-xl border p-4" style={{ borderColor: LINHA }}>
        <p className="text-[15px] font-bold leading-tight">{t.alvo.length > 60 ? `${t.alvo.slice(0, 58)}…` : t.alvo}</p>
        <p className="mt-1 text-[14px] leading-snug" style={{ color: CINZA }}>{t.sugestao.length > 170 ? `${t.sugestao.slice(0, 168)}…` : t.sugestao}</p>
      </div>)}
      {!ts.length && fora.map((f, i) => <div key={i} className="rounded-xl border p-4 text-[15px]" style={{ borderColor: LINHA }}>{f}</div>)}
    </div>
  </div>;
}

function Voce({ d }: { d: Dados }) {
  const dep = d.relatorio.depende_do_cliente || [], perg = (d.ficha?.perguntas || []).slice(0, 3).map(x => x.replace(/\bO cliente\b/g, "Você").replace(/\bo cliente\b/g, "você").replace(/\bdo cliente\b/g, "seu"));
  return <div>
    <Titulo sobre="Para a próxima semana" t="O que precisamos de você" />
    <div className="mt-8 grid grid-cols-2 gap-8 px-16">
      <div>{dep.length ? <ul className="space-y-4">{dep.slice(0, 5).map((x, i) => <li key={i} className="flex gap-3 text-[19px] leading-snug"><span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[14px] font-bold text-white" style={{ background: AZUL }}>{i + 1}</span><span>{x}</span></li>)}</ul>
        : <p className="text-[19px]" style={{ color: CINZA }}>Nada pendente do seu lado nesta semana.</p>}</div>
      {perg.length > 0 && <div className="rounded-2xl p-6" style={{ background: "#F1F5F9" }}>
        <p className="text-[14px] font-semibold uppercase tracking-wide" style={{ color: AZUL }}>Para decidirmos melhor</p>
        <ul className="mt-3 space-y-3 text-[17px] leading-snug">{perg.map((x, i) => <li key={i}>{x}</li>)}</ul>
      </div>}
    </div>
  </div>;
}

function Fim({ cliente }: { cliente: string }) {
  return <div className="flex h-full flex-col items-start justify-center p-16" style={{ background: NAVY, color: "white" }}>
    <p className="text-[22px] font-bold"><span>Mercado</span><span style={{ color: "#60A5FA" }}>Mind</span></p>
    <h2 className="mt-6 text-[48px] font-bold leading-tight">Seguimos acompanhando {cliente} todos os dias.</h2>
    <p className="mt-4 text-[20px] text-blue-100">Qualquer dúvida, é só falar com a gente no grupo.</p>
  </div>;
}
