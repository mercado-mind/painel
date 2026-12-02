import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Loader2, X } from "lucide-react";
import { apiRequest } from "@/lib/api";
import { cn } from "@/lib/utils";

type Dia = { dia: string; templates: number; envios: number; ia: number; respostas: number; retomadas: number; outrasIa: number };
type Custos = {
  de: string; ate: string; custoTemplate: number; registroIaDesde: string | null; orcamentoMes: number; tetoTokensDia: number;
  totais: { total: number; templates: number; envios: number; ia: number; tokens: number; respostas: number; retomadas: number };
  porResultado: { leads: number; reunioes: number; porLead: number | null; porReuniao: number | null };
  serie: Dia[];
  porPasso: { cod: string; titulo: string; trilha: string; envios: number; custo: number }[];
  porTrilha: { trilha: string; envios: number; custo: number; leads: number; porLead: number }[];
  iaPorTipo: { tipo: string; chamadas: number; brl: number }[];
  meses: { mes: string; ia: number; respostas: number }[];
};

const COR = { templates: "#d97706", ia: "#7c3aed" }; // validado (CVD ΔE 34,6)
const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const hojeSP = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
const somaDias = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const ddmm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const TIPO: Record<string, string> = { resposta: "Respostas aos leads", retomada: "Retomadas (lead sumiu)", operador: "Conversa com você no WhatsApp", simulador: "Testes no simulador", audio: "Áudios transcritos" };
const TRILHA: Record<string, string> = { publicidade: "Publicidade", comunidade: "Comunidade", curso: "Curso" };

function periodo(k: string): [string, string] {
  const h = hojeSP();
  if (k === "mes") return [`${h.slice(0, 7)}-01`, h];
  if (k === "mesPassado") { const fimAnt = somaDias(`${h.slice(0, 7)}-01`, -1); return [`${fimAnt.slice(0, 7)}-01`, fimAnt]; }
  if (k === "7") return [somaDias(h, -6), h];
  return [somaDias(h, -29), h];
}
const PRESETS: [string, string][] = [["mes", "Este mês"], ["mesPassado", "Mês passado"], ["7", "7 dias"], ["30", "30 dias"], ["custom", "Escolher datas"]];

/** Custos em detalhe (02/12): período, gráfico por dia, por template, por trilha e por tipo de uso da IA. */
export function CustosDetalhe({ fechar }: { fechar: () => void }) {
  const [preset, setPreset] = useState("mes");
  const [custom, setCustom] = useState<[string, string]>(periodo("30"));
  const [mostrar, setMostrar] = useState<"tudo" | "templates" | "ia">("tudo");
  const [de, ate] = preset === "custom" ? custom : periodo(preset);
  const q = useQuery<Custos>({ queryKey: ["sdr-custos", de, ate], queryFn: () => apiRequest(`/api/comercial/sdr/custos?de=${de}&ate=${ate}`, { noCache: true }) as Promise<Custos>, retry: false, placeholderData: (p) => p });
  const d = q.data;
  const serie = useMemo(() => (d?.serie || []).map((x) => ({ ...x, rot: ddmm(x.dia) })), [d]);
  const tituloSerie = mostrar === "templates" ? "Templates por dia" : mostrar === "ia" ? "IA por dia" : "Gasto por dia (templates + IA)";

  return <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
    <header className="flex flex-wrap items-center gap-3 border-b border-slate-100 px-5 py-3.5">
      <div><h3 className="text-sm font-bold text-slate-900">Custos em detalhe</h3><p className="text-xs text-slate-500">Templates das trilhas (DataCrazy) e IA (Claude), por dia.</p></div>
      <button type="button" onClick={fechar} className="ml-auto rounded-md p-1.5 text-slate-500 hover:bg-slate-100" aria-label="Fechar custos"><X className="h-4 w-4" /></button>
    </header>
    <div className="space-y-5 p-5">
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex flex-wrap rounded-lg border border-slate-200 bg-white p-0.5">{PRESETS.map(([k, t]) =>
          <button key={k} type="button" onClick={() => setPreset(k)} className={cn("rounded-md px-3 py-1.5 text-xs font-bold", preset === k ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100")}>{t}</button>)}</div>
        {preset === "custom" && <div className="flex items-center gap-1.5 text-xs text-slate-600">
          <input type="date" value={custom[0]} max={custom[1]} onChange={(e) => e.target.value && setCustom([e.target.value, custom[1]])} className="rounded-md border border-slate-200 px-2 py-1" />até
          <input type="date" value={custom[1]} min={custom[0]} max={hojeSP()} onChange={(e) => e.target.value && setCustom([custom[0], e.target.value])} className="rounded-md border border-slate-200 px-2 py-1" /></div>}
        <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">{([["tudo", "Tudo"], ["templates", "Templates"], ["ia", "IA"]] as const).map(([k, t]) =>
          <button key={k} type="button" onClick={() => setMostrar(k)} className={cn("rounded-md px-3 py-1.5 text-xs font-bold", mostrar === k ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100")}>{t}</button>)}</div>
        {q.isFetching && <Loader2 className="h-4 w-4 animate-spin text-blue-600" />}
      </div>

      {q.isError && !d && <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-900">{(q.error as Error)?.message || "Não foi possível carregar os custos."}</p>}
      {!d && q.isLoading && <div className="flex min-h-[200px] items-center justify-center"><Loader2 className="h-5 w-5 animate-spin text-blue-600" /></div>}
      {d && <>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <Tile rotulo="Total no período" valor={brl(mostrar === "templates" ? d.totais.templates : mostrar === "ia" ? d.totais.ia : d.totais.total)} sub={`${ddmm(d.de)} a ${ddmm(d.ate)}`} />
          <Tile rotulo="Templates" valor={brl(d.totais.templates)} sub={`${d.totais.envios} envios × ${brl(d.custoTemplate)}`} cor={COR.templates} />
          <Tile rotulo="IA" valor={`≈ ${brl(d.totais.ia)}`} sub={`${d.totais.respostas} respostas · ${d.totais.retomadas} retomadas · ${d.totais.tokens.toLocaleString("pt-BR")} tokens`} cor={COR.ia} />
          <Tile rotulo="Por lead do quiz" valor={d.porResultado.porLead != null ? brl(d.porResultado.porLead) : "—"} sub={`${d.porResultado.leads} leads no período`} />
          <Tile rotulo="Por reunião marcada" valor={d.porResultado.porReuniao != null ? brl(d.porResultado.porReuniao) : "—"} sub={`${d.porResultado.reunioes} reuniões ou ligações`} />
        </div>

        {d.registroIaDesde && d.de < d.registroIaDesde && mostrar !== "templates" && <p className="rounded-md bg-slate-50 px-3 py-2 text-xs text-slate-600">A IA passou a ser registrada dia a dia em {ddmm(d.registroIaDesde)}. Antes disso só existe o total de cada mês (tabela “IA por mês” abaixo).</p>}

        <div>
          <div className="mb-2 flex flex-wrap items-center gap-3"><h4 className="text-sm font-bold text-slate-900">{tituloSerie}</h4>
            {mostrar === "tudo" && <div className="flex items-center gap-3 text-xs text-slate-600"><span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: COR.templates }} />Templates</span><span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: COR.ia }} />IA</span></div>}</div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={serie} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barCategoryGap="25%">
                <CartesianGrid vertical={false} stroke="#e2e8f0" />
                <XAxis dataKey="rot" tick={{ fontSize: 11, fill: "#64748b" }} tickLine={false} axisLine={{ stroke: "#cbd5e1" }} interval="preserveStartEnd" minTickGap={14} />
                <YAxis tick={{ fontSize: 11, fill: "#64748b" }} tickLine={false} axisLine={false} width={56} tickFormatter={(v) => `R$ ${Number(v).toLocaleString("pt-BR", { maximumFractionDigits: 0 })}`} />
                <Tooltip cursor={{ fill: "#f1f5f9" }} content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const x = payload[0].payload as Dia;
                  return <div className="rounded-md border border-slate-200 bg-white px-3 py-2 text-xs shadow">
                    <div className="mb-1 font-bold text-slate-900">{ddmm(x.dia)}</div>
                    {mostrar !== "ia" && <div className="flex justify-between gap-4 text-slate-700"><span><span className="mr-1.5 inline-block h-2 w-2 rounded-sm" style={{ background: COR.templates }} />Templates ({x.envios})</span><b>{brl(x.templates)}</b></div>}
                    {mostrar !== "templates" && <div className="flex justify-between gap-4 text-slate-700"><span><span className="mr-1.5 inline-block h-2 w-2 rounded-sm" style={{ background: COR.ia }} />IA ({x.respostas} resp. · {x.retomadas} retom.)</span><b>{brl(x.ia)}</b></div>}
                    {mostrar === "tudo" && <div className="mt-1 flex justify-between gap-4 border-t border-slate-100 pt-1 font-bold text-slate-900"><span>Total</span><span>{brl(x.templates + x.ia)}</span></div>}
                  </div>;
                }} />
                {mostrar !== "ia" && <Bar dataKey="templates" stackId="a" fill={COR.templates} stroke="#fff" strokeWidth={2} radius={mostrar === "templates" ? [4, 4, 0, 0] : [0, 0, 0, 0]} maxBarSize={28} />}
                {mostrar !== "templates" && <Bar dataKey="ia" stackId="a" fill={COR.ia} stroke="#fff" strokeWidth={2} radius={[4, 4, 0, 0]} maxBarSize={28} />}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="grid gap-4 xl:grid-cols-2">
          {mostrar !== "ia" && <Tabela titulo="Templates por passo" vazio="Nenhum template real no período."
            cab={["Passo", "Trilha", "Envios", "Custo"]} linhas={d.porPasso.map((p) => [`${p.cod} · ${p.titulo}`, TRILHA[p.trilha] || p.trilha, String(p.envios), brl(p.custo)])} />}
          {mostrar !== "ia" && <Tabela titulo="Templates por trilha" vazio="Nenhum template real no período."
            cab={["Trilha", "Leads", "Envios", "Custo", "Por lead"]} linhas={d.porTrilha.map((t) => [TRILHA[t.trilha] || t.trilha, String(t.leads), String(t.envios), brl(t.custo), brl(t.porLead)])} />}
          {mostrar !== "templates" && <Tabela titulo="IA por tipo de uso" vazio="Nada registrado no período."
            cab={["Uso", "Chamadas", "Custo"]} linhas={d.iaPorTipo.map((x) => [TIPO[x.tipo] || x.tipo, String(x.chamadas), `≈ ${brl(x.brl)}`])} />}
          {mostrar !== "templates" && <Tabela titulo="IA por mês" vazio="Sem registro."
            cab={["Mês", "Respostas", "Custo"]} linhas={d.meses.slice(-6).reverse().map((m) => [`${m.mes.slice(5, 7)}/${m.mes.slice(0, 4)}`, String(m.respostas), `≈ ${brl(m.ia)}`])} />}
        </div>
        <Tabela titulo="Dia a dia" vazio="" cab={["Dia", "Envios", "Templates", "Respostas IA", "Retomadas", "IA", "Total"]}
          linhas={[...d.serie].reverse().filter((x) => x.templates || x.ia).map((x) => [ddmm(x.dia), String(x.envios), brl(x.templates), String(x.respostas), String(x.retomadas), brl(x.ia), brl(x.templates + x.ia)])} recolhida />
        <p className="text-xs text-slate-500">Templates: só os das trilhas (cada envio real × {brl(d.custoTemplate)}, ajustável na aba Cadência). Teto do mês: {brl(d.orcamentoMes)}. IA em reais com dólar a R$ 5,40. Mensagens pelo número do atendimento (Evolution) não têm custo por envio.</p>
      </>}
    </div>
  </section>;
}

function Tile({ rotulo, valor, sub, cor }: { rotulo: string; valor: string; sub?: string; cor?: string }) {
  return <div className="rounded-lg border border-slate-200 p-3">
    <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">{cor && <span className="h-2 w-2 rounded-sm" style={{ background: cor }} />}{rotulo}</div>
    <div className="mt-1 text-xl font-bold tabular-nums text-slate-900">{valor}</div>
    {sub && <div className="mt-0.5 text-xs text-slate-500">{sub}</div>}
  </div>;
}
function Tabela({ titulo, cab, linhas, vazio, recolhida }: { titulo: string; cab: string[]; linhas: string[][]; vazio: string; recolhida?: boolean }) {
  const corpo = linhas.length ? <div className="overflow-x-auto"><table className="w-full text-sm">
    <thead><tr className="text-left text-[11px] uppercase tracking-wide text-slate-500">{cab.map((c, i) => <th key={c} className={cn("pb-2 font-semibold", i && "text-right")}>{c}</th>)}</tr></thead>
    <tbody className="divide-y divide-slate-100">{linhas.map((l, i) => <tr key={i}>{l.map((c, j) => <td key={j} className={cn("py-2 tabular-nums", j ? "text-right" : "text-slate-800")}>{c}</td>)}</tr>)}</tbody>
  </table></div> : <p className="text-xs text-slate-500">{vazio}</p>;
  if (recolhida) return <details className="rounded-lg border border-slate-200 p-3"><summary className="cursor-pointer text-sm font-bold text-slate-900">{titulo} (tabela)</summary><div className="mt-2">{corpo}</div></details>;
  return <div className="rounded-lg border border-slate-200 p-3"><h4 className="mb-2 text-sm font-bold text-slate-900">{titulo}</h4>{corpo}</div>;
}
