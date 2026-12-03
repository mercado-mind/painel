import { Loader2 } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Ajuda } from "@/components/sdr/Ajuda";
import { cn } from "@/lib/utils";

/* Tipos e utilitários comuns da aba Publicidade. */

export type Totais = { cost: number; revenue: number; units: number; clicks: number; impressions: number };
export type Metricas = { impressions: number; clicks: number; cost: number; cpc: number; units: number; revenue: number; roas: number; acos: number; cvr: number };
export type JanelaKey = "30d" | "15d" | "7d" | "d1";
export const JANELAS: [JanelaKey, string, number][] = [["30d", "30 dias", 30], ["15d", "15 dias", 15], ["7d", "7 dias", 7], ["d1", "Ontem", 1]];

export type JanelaResumo = { status: string; doDia: boolean; date_from: string; date_to: string; collected_at: string; error: string | null; avisos: string[]; duration_ms: number | null; campanhas: Totais | null; anuncios: Totais | null; coverage: { cost_pct: number; revenue_pct: number } | null };
export type ContaResumo = { owner_id: string; cliente: string; janelas: Partial<Record<JanelaKey, JanelaResumo>>; ultima: string | null };
export type Rodada = { inicio: string; fim: string; contas: number; completas: number; parciais: number; erros: number; interrompida: boolean; motivo?: string; porConta?: { owner_id: string; cliente?: string; status: string }[] };
export type Coleta = { ontem: string; contas: ContaResumo[]; rodadas: Rodada[]; resumo: { contas: number; janelas: number; completasDoDia: number; parciaisDoDia: number; errosDoDia: number; antigas: number; ultimaColeta: string | null } };

export type Regua = Record<string, number>;
export type BlocoDef = { id: string; titulo: string; sub?: string; ajuda: string; fontes: string[]; padrao: string[] };
export type FrenteDef = { key: string; titulo: string; resumo: string; quando: string; quem: string; blocos: BlocoDef[] };
export type ReguaCampo = { k: string; rotulo: string; un: string; min: number; max: number; passo?: number; ajuda: string };
export type Fonte = { id: string; titulo: string; onde: string; status: string };
export type AgenteCfg = {
  versaoPadrao: string; reguaCampos: { grupo: string; ajuda: string; campos: ReguaCampo[] }[]; gerais: BlocoDef[]; frentes: FrenteDef[]; fontes: Fonte[];
  padrao: { regua: Regua; listas: Record<string, string[]> }; regua: Regua; listas: Record<string, string[]>; personalizados: string[];
  historico: { em: string; por: string; campos: string[]; rotulos: string[] }[];
};

export const brl = (v: number | null | undefined, d = 2) => (v == null || !Number.isFinite(v) ? "—" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: d, maximumFractionDigits: d }));
export const int = (v: number | null | undefined) => (v == null || !Number.isFinite(v) ? "—" : Math.round(v).toLocaleString("pt-BR"));
export const num = (v: number | null | undefined, d = 2) => (v == null || !Number.isFinite(v) ? "—" : v.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d }));
export const dia = (d: string) => (d ? d.split("-").reverse().slice(0, 2).join("/") : "—");
export const quando = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }) : "—");
export const roas = (t?: { cost: number; revenue: number } | null) => (t && t.cost > 0 ? t.revenue / t.cost : null);
export const acos = (t?: { cost: number; revenue: number } | null) => (t && t.revenue > 0 ? (t.cost / t.revenue) * 100 : null);
export const cpc = (t?: { cost: number; clicks: number } | null) => (t && t.clicks > 0 ? t.cost / t.clicks : null);
export const conv = (t?: { units: number; clicks: number } | null) => (t && t.clicks > 0 ? (t.units / t.clicks) * 100 : null);

export function Pill({ children, className, title }: { children: React.ReactNode; className?: string; title?: string }) {
  return <span title={title} className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-semibold", className)}>{children}</span>;
}
export const TOM = {
  ok: "border-emerald-200 bg-emerald-50 text-emerald-700",
  warn: "border-amber-200 bg-amber-50 text-amber-800",
  bad: "border-rose-200 bg-rose-50 text-rose-700",
  mute: "border-slate-200 bg-slate-50 text-slate-500",
  info: "border-blue-200 bg-blue-50 text-blue-700",
};
export const STATUS_JANELA: Record<string, [string, string]> = { completo: ["Completo", TOM.ok], parcial: ["Parcial", TOM.warn], erro: ["Erro", TOM.bad], nao_coletado: ["Não coletado", TOM.mute] };

export function Loading({ texto = "Carregando…" }: { texto?: string }) {
  return <div className="flex min-h-[200px] items-center justify-center gap-2 text-sm text-slate-500"><Loader2 className="h-5 w-5 animate-spin text-blue-700" />{texto}</div>;
}
export function Erro({ error }: { error: unknown }) {
  return <Card className="border-amber-200 bg-amber-50"><CardContent className="p-4 text-sm text-amber-900">{(error as Error)?.message || "Erro ao carregar."}</CardContent></Card>;
}
export function Vazio({ titulo, children, icone }: { titulo: string; children?: React.ReactNode; icone?: React.ReactNode }) {
  return <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center">
    {icone && <div className="rounded-full bg-slate-100 p-3 text-slate-500">{icone}</div>}
    <p className="text-sm font-semibold text-slate-800">{titulo}</p>
    {children && <div className="max-w-xl text-sm text-slate-500">{children}</div>}
  </div>;
}

export function Kpi({ titulo, valor, sub, ajuda, tom, delta }: { titulo: string; valor: string; sub?: React.ReactNode; ajuda?: string; tom?: string; delta?: React.ReactNode }) {
  return <div className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
    <p className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">{titulo}{ajuda && <Ajuda titulo={titulo}>{ajuda}</Ajuda>}</p>
    <div className="mt-1 flex flex-wrap items-baseline gap-x-2"><p className={cn("whitespace-nowrap text-xl font-bold tabular-nums text-slate-900", tom)}>{valor}</p>{delta && <span className="whitespace-nowrap">{delta}</span>}</div>
    {sub && <p className="mt-0.5 text-xs text-slate-500">{sub}</p>}
  </div>;
}

/** Variação de uma janela curta contra a de 30 dias. "melhor" diz se subir é bom (ROAS) ou ruim (CPC, ACOS). */
export function Delta({ atual, base, melhor = "alto", pct = true }: { atual: number | null; base: number | null; melhor?: "alto" | "baixo"; pct?: boolean }) {
  if (atual == null || base == null || base === 0) return null;
  const v = ((atual - base) / Math.abs(base)) * 100;
  if (Math.abs(v) < 1) return <span className="text-[11px] font-semibold text-slate-400">estável</span>;
  const bom = melhor === "alto" ? v > 0 : v < 0;
  return <span className={cn("text-[11px] font-semibold tabular-nums", bom ? "text-emerald-600" : "text-rose-600")}>{v > 0 ? "▲" : "▼"} {pct ? `${num(Math.abs(v), 0)}%` : ""}</span>;
}

/** Seção com título, subtítulo e "?" (mesmo padrão da IA do SDR). */
export function Secao({ titulo, sub, ajuda, acao, children, className }: { titulo: string; sub?: React.ReactNode; ajuda?: React.ReactNode; acao?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return <section className={cn("rounded-xl border border-slate-200 bg-white shadow-sm", className)}>
    <header className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 px-4 py-3">
      <div className="min-w-0"><h3 className="flex items-center gap-1 text-sm font-bold text-slate-900">{titulo}{ajuda && <Ajuda titulo={titulo}>{ajuda}</Ajuda>}</h3>{sub && <p className="mt-0.5 text-xs text-slate-500">{sub}</p>}</div>
      {acao}
    </header>
    <div className="p-4">{children}</div>
  </section>;
}
