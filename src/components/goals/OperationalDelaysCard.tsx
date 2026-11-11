import { Link } from "react-router-dom";
import { ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { HelpButton } from "@/components/HelpDialog";
import { HELP } from "@/lib/sectionHelp";
import { cn } from "@/lib/utils";

interface LateTask { id: string; name: string; listName: string | null; status: string | null; url: string | null; due: string; evaluation: string; contested: boolean; forgiven: boolean }
interface Person { id: string; name: string; total: number; late: number; onTime: number; upcoming: number; pct: number | null; hitIndividual: boolean; bonus: number; openLate: number; standBy: number; lateTasks: LateTask[] }
export interface OperationalData {
  configured: boolean;
  rules: { individualMaxPct: number; groupBands: Array<{ maxPct: number; value: number }>; groupAboveValue: number };
  group: { total: number; late: number; onTime: number; upcoming: number; pct: number | null; band: { label: string; value: number } };
  bonusTotal: number | null;
  people: Person[];
  viewerLinked: boolean;
  pendingApprovals: number | null;
  teamSize: number;
  error?: string;
}

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const pctTxt = (v: number | null) => (v === null ? "—" : `${v.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`);
const date = (d: string) => d.split("-").reverse().join("/");

function TaskLine({ t }: { t: LateTask }) {
  return (
    <li className="text-xs text-slate-600">
      <span className="font-medium text-slate-800">{t.name}</span>
      {t.url && <a href={t.url} target="_blank" rel="noreferrer" aria-label="Abrir no ClickUp" className="ml-1 inline-flex align-middle text-slate-400 hover:text-blue-600"><ExternalLink className="h-3 w-3" /></a>}
      <span> · venceu {date(t.due)}{t.evaluation === "atrasada_aberta" ? ` · ${t.status || "aberta"}` : " · entregue depois"}</span>
      {t.contested && <span className="ml-1 rounded bg-red-50 px-1 text-[10px] text-red-700">adiada depois de vencer</span>}
      {t.forgiven && <span className="ml-1 rounded bg-emerald-50 px-1 text-[10px] text-emerald-700">novo prazo aprovado</span>}
    </li>
  );
}

/** Atrasadas em aberto (o que ainda falta fazer). As já entregues com atraso contam na meta, mas ficam à parte. */
function LateList({ p }: { p: Person }) {
  const open = p.lateTasks.filter((t) => t.evaluation === "atrasada_aberta");
  const delivered = p.lateTasks.filter((t) => t.evaluation !== "atrasada_aberta");
  if (!p.lateTasks.length) return null;
  return (
    <div className="mt-1 space-y-1">
      {open.length > 0 ? (
        <details>
          <summary className="cursor-pointer text-xs text-blue-700">Ver as {open.length} atrasadas em aberto{p.standBy ? ` (${p.standBy} em stand by)` : ""}</summary>
          <ul className="mt-1 space-y-1">{open.map((t) => <TaskLine key={t.id} t={t} />)}</ul>
        </details>
      ) : <p className="text-xs text-emerald-700">Nenhuma atrasada em aberto</p>}
      {delivered.length > 0 && (
        <details>
          <summary className="cursor-pointer text-xs text-slate-500">{delivered.length} {delivered.length === 1 ? "já entregue" : "já entregues"} com atraso (contam na meta)</summary>
          <ul className="mt-1 space-y-1">{delivered.map((t) => <TaskLine key={t.id} t={t} />)}</ul>
        </details>
      )}
    </div>
  );
}

function Badge({ p, max }: { p: Person; max: number }) {
  return (
    <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", p.pct === null ? "bg-slate-100 text-slate-500" : p.hitIndividual ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-700")}>
      {p.pct === null ? "Sem tarefas" : p.hitIndividual ? "Batendo" : `Acima de ${max}%`}
    </span>
  );
}

/** Aba Meta › Operacional: atraso do grupo e de cada pessoa, e o bônus de cada um. */
export function OperationalDelaysCard({ d, isAdmin }: { d: OperationalData; isAdmin: boolean }) {
  if (d.error) return <Card className="border-amber-200 bg-amber-50"><CardContent className="p-4 text-sm text-amber-800">{d.error}</CardContent></Card>;
  if (!d.configured) {
    return (
      <Card className="border-blue-200 bg-blue-50"><CardContent className="flex flex-wrap items-center justify-between gap-2 p-4 text-sm text-blue-900">
        <span>A meta de atraso ainda não tem time definido.</span>
        {isAdmin && <Button asChild size="sm"><Link to="/configuracoes/meta">Definir o time operacional</Link></Button>}
      </CardContent></Card>
    );
  }
  const r = d.rules;
  const [b1, b2] = r.groupBands;
  const g = d.group;
  const limit = b2?.maxPct ?? 15;
  const barMax = Math.max(limit * 2, g.pct ?? 0, 1);
  const at = (v: number) => `${Math.min(100, (v / barMax) * 100)}%`;
  const tone = g.pct === null ? "bg-slate-300" : g.pct <= b1.maxPct ? "bg-emerald-500" : g.pct <= limit ? "bg-amber-500" : "bg-red-500";
  return (
    <Card className="min-w-0 border-slate-200 shadow-sm">
      <CardHeader className="space-y-1">
        <CardTitle className="flex items-center gap-1 text-base">Operacional · tarefas em atraso<HelpButton title="Tarefas em atraso" help={HELP["goal.delays"]} /></CardTitle>
        <p className="text-xs text-slate-500">
          Meta individual: até {r.individualMaxPct}% de atraso. Quem bate leva {brl(b1.value)} se o grupo ficar até {b1.maxPct}%, {brl(b2.value)} de {b1.maxPct}% a {b2.maxPct}%. Acima de {b2.maxPct}% no grupo, ninguém leva.
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-4 md:grid-cols-[minmax(0,260px)_1fr] md:items-center">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Atraso do grupo</p>
            <p className="text-3xl font-bold text-slate-900">{pctTxt(g.pct)}</p>
            <p className="text-xs text-slate-500">{g.late} atrasadas de {g.total} tarefas{g.upcoming ? ` · ${g.upcoming} a vencer` : ""}</p>
            <p className="mt-1 text-xs font-semibold text-slate-700">{g.band.value ? `${g.band.label}: quem bater a meta leva ${brl(g.band.value)}` : g.band.label}</p>
          </div>
          <div className="min-w-0 pt-5">
            <div className="relative h-3 rounded-full bg-slate-100">
              <div className={cn("absolute inset-y-0 left-0 rounded-full", tone)} style={{ width: at(g.pct ?? 0) }} />
              {[b1.maxPct, limit].map((v) => (
                <div key={v} className="absolute -top-5 bottom-[-4px] w-0" style={{ left: at(v) }}>
                  <span className="absolute -translate-x-1/2 whitespace-nowrap text-[10px] font-semibold text-slate-500">{v}%</span>
                  <div className="absolute top-4 h-[calc(100%-1rem)] w-[2px] -translate-x-1/2 bg-slate-400" />
                </div>
              ))}
            </div>
          </div>
        </div>

        {isAdmin && (
          <div className="flex flex-wrap items-center gap-3 rounded-lg bg-slate-50 px-3 py-2 text-sm">
            {d.bonusTotal !== null && <span>Bônus de atraso no mês: <b>{brl(d.bonusTotal)}</b></span>}
            {!!d.pendingApprovals && (
              <Link to="/gestao-operacional/aprovar-tarefas" className="font-medium text-blue-700 hover:underline">
                {d.pendingApprovals} {d.pendingApprovals === 1 ? "adiamento esperando" : "adiamentos esperando"} decisão em Aprovar Tarefas
              </Link>
            )}
          </div>
        )}

        {!d.viewerLinked ? (
          <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">Seu login ainda não está ligado ao seu usuário do ClickUp. Peça ao admin para ligar em Configurações › Meta.</p>
        ) : (
          <>
          <ul className="space-y-3 md:hidden">
            {d.people.map((p) => (
              <li key={p.id} className="rounded-lg border border-slate-200 p-3">
                <div className="flex items-start justify-between gap-2"><p className="font-medium text-slate-900">{p.name}</p><Badge p={p} max={r.individualMaxPct} /></div>
                <p className="mt-1 text-2xl font-bold text-slate-900">{pctTxt(p.pct)}</p>
                <p className="text-xs text-slate-500">{p.late} atrasadas de {p.total} tarefas{p.upcoming ? ` · ${p.upcoming} a vencer` : ""}</p>
                <p className="mt-1 text-sm">Bônus: <b>{p.bonus ? brl(p.bonus) : "—"}</b></p>
                <LateList p={p} />
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead className="border-b text-xs uppercase tracking-wide text-slate-400">
                <tr><th className="pb-2 pr-3">Pessoa</th><th className="pb-2 pr-3">Tarefas</th><th className="pb-2 pr-3">Atrasadas</th><th className="pb-2 pr-3">Atraso</th><th className="pb-2 pr-3">Meta individual</th><th className="pb-2">Bônus</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {d.people.map((p) => (
                  <tr key={p.id} className="align-top">
                    <td className="py-2 pr-3">
                      <p className="font-medium text-slate-900">{p.name}</p>
                      <LateList p={p} />
                    </td>
                    <td className="py-2 pr-3">{p.total}{p.upcoming ? <span className="text-xs text-slate-400"> (+{p.upcoming} a vencer)</span> : null}</td>
                    <td className="py-2 pr-3">{p.late}</td>
                    <td className="py-2 pr-3 font-semibold">{pctTxt(p.pct)}</td>
                    <td className="py-2 pr-3"><Badge p={p} max={r.individualMaxPct} /></td>
                    <td className="py-2 font-semibold">{p.bonus ? brl(p.bonus) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
