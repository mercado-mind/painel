import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api";
import { cn } from "@/lib/utils";

/** Conta reversa da meta do mês e a meta do dia do Henrique. As taxas começam pelas reais do CRM e o Kaue pode ajustar. */
export type MetasData = {
  config: { meta: number; super: number; vendas: number; lig: number; reun: number; speed: number };
  metrics: {
    score: { calls: number; answered: number; meetings: number; wonMonth: number; wonMonthValue: number; meetingsMonth: number };
    costs: { leadsMonth: number; leadToMeeting: number | null; meetingToSale: number | null; wonMonthValue: number; wonMonth: number; meetingsMonth: number };
    activity: { day: string; leadsMessaged: number; newLeads: number; leadsReplied: number }[];
    speed: { medianShift: number | null; underTarget: number | null; noContact: number };
  };
  rates: { contactToAnswer: number | null; answerToMeeting: number | null; meetingToSale: number | null };
  goal: { revenue: { realized: number | null } } | null;
  chegando?: { firstContactAt: string | null }[];
};

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const num = (n: number) => Math.ceil(n).toLocaleString("pt-BR");
const KEY = "sdr-metas-v1";

function diasUteisRestantes() {
  const br = new Date(Date.now() - 3 * 3600_000);
  const y = br.getUTCFullYear(), m = br.getUTCMonth();
  let n = 0;
  for (let d = br.getUTCDate(); d <= new Date(Date.UTC(y, m + 1, 0)).getUTCDate(); d++) { const w = new Date(Date.UTC(y, m, d)).getUTCDay(); if (w >= 1 && w <= 5) n++; }
  return Math.max(1, n);
}

function Field({ label, value, onChange, suffix, hint }: { label: string; value: number; onChange: (v: number) => void; suffix?: string; hint?: string }) {
  return <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">{label}
    <span className="flex items-center gap-1"><input type="number" inputMode="decimal" min={0} value={Number.isFinite(value) ? value : ""} onChange={(e) => onChange(Number(e.target.value))} className="w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 text-sm font-normal text-slate-900" />{suffix && <span className="text-slate-400">{suffix}</span>}</span>
    {hint && <span className="text-[11px] font-normal text-slate-400">{hint}</span>}</label>;
}
function Bar({ label, value, goal, sub }: { label: string; value: number; goal: number; sub?: string }) {
  const pct = goal > 0 ? Math.min(100, (value / goal) * 100) : 0;
  return <div className="rounded-lg border border-slate-200 bg-white p-3">
    <div className="flex items-baseline justify-between gap-2"><span className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</span><span className="text-xs text-slate-400">{sub}</span></div>
    <p className="mt-0.5 text-2xl font-extrabold tabular-nums">{value.toLocaleString("pt-BR")}<span className="text-base font-semibold text-slate-400"> / {Math.ceil(goal).toLocaleString("pt-BR")}</span></p>
    <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100"><div className={cn("h-full rounded-full", pct >= 100 ? "bg-emerald-500" : pct >= 50 ? "bg-blue-600" : "bg-amber-500")} style={{ width: `${pct}%` }} /></div>
  </div>;
}

export function MetasTab({ d }: { d: MetasData }) {
  const c = d.metrics.costs, sc = d.metrics.score;
  const agenda = useQuery<{ items: { at: string; status: string }[] }>({ queryKey: ["sdr-agenda"], queryFn: () => apiRequest("/api/comercial/sdr/agenda", { noCache: true }) as Promise<any>, refetchInterval: 30_000, retry: false, refetchOnWindowFocus: false });
  const real = { lr: c.leadToMeeting ?? 10, rv: d.rates.meetingToSale ?? c.meetingToSale ?? 30 };
  const [st, setSt] = useState(() => {
    try { const raw = JSON.parse(localStorage.getItem(KEY) || "null"); if (raw) return raw as { meta: number; sup: number; ticket: number; lr: number; rv: number }; } catch { /* sem armazenamento */ }
    return { meta: d.config.meta, sup: d.config.super, ticket: 2500, lr: Math.round(real.lr), rv: Math.round(real.rv) };
  });
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch { /* sem armazenamento */ } }, [st]);
  const set = (k: keyof typeof st) => (v: number) => setSt((s: typeof st) => ({ ...s, [k]: v }));
  const dias = diasUteisRestantes();
  const vendidoR = d.goal?.revenue.realized ?? sc.wonMonthValue ?? 0;

  const plano = useMemo(() => [["Meta", st.meta], ["Super meta", st.sup]].map(([nome, alvo]) => {
    const falta = Math.max(0, (alvo as number) - vendidoR);
    const vendas = st.ticket > 0 ? Math.ceil(falta / st.ticket) : 0;
    const reunioes = st.rv > 0 ? Math.ceil(vendas / (st.rv / 100)) : 0;
    const leads = st.lr > 0 ? Math.ceil(reunioes / (st.lr / 100)) : 0;
    return { nome: nome as string, alvo: alvo as number, falta, vendas, reunioes, leads, vendasTotal: st.ticket > 0 ? Math.ceil((alvo as number) / st.ticket) : 0 };
  }), [st, vendidoR]);

  const hoje = d.metrics.activity[d.metrics.activity.length - 1];
  const p = plano[0];
  const alvoDia = { leads: p.leads / dias, reunioes: p.reunioes / dias, vendas: p.vendas / dias };
  const agendaHoje = (agenda.data?.items || []).filter((i) => new Date(Date.parse(i.at) - 3 * 3600_000).toISOString().slice(0, 10) === new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10)).length;
  const semContato = (d.chegando || []).filter((x) => !x.firstContactAt).length;

  return <div className="space-y-4">
    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <h2 className="text-sm font-bold">Premissas da conta reversa</h2>
      <p className="mb-3 text-xs text-slate-500">Mude à vontade: tudo abaixo recalcula na hora. As taxas já começam pelas reais do CRM (últimos dias): lead→reunião {c.leadToMeeting == null ? "sem dado" : `${c.leadToMeeting.toLocaleString("pt-BR")}%`}, reunião→venda {d.rates.meetingToSale == null && c.meetingToSale == null ? "sem dado" : `${(d.rates.meetingToSale ?? c.meetingToSale)!.toLocaleString("pt-BR")}%`}.</p>
      <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(150px,1fr))]">
        <Field label="Meta do mês" value={st.meta} onChange={set("meta")} suffix="R$" />
        <Field label="Super meta" value={st.sup} onChange={set("sup")} suffix="R$" />
        <Field label="Ticket médio" value={st.ticket} onChange={set("ticket")} suffix="R$" hint="planos novos: 2.500" />
        <Field label="Lead qualificado → reunião" value={st.lr} onChange={set("lr")} suffix="%" />
        <Field label="Reunião → venda" value={st.rv} onChange={set("rv")} suffix="%" />
      </div>
    </section>

    <section className="grid gap-4 md:grid-cols-2">
      {plano.map((x) => <div key={x.nome} className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <header className="border-b border-slate-100 px-4 py-2.5"><h2 className="text-sm font-bold">{x.nome}: {brl(x.alvo)}</h2><p className="text-xs text-slate-500">Já vendido no mês: {brl(vendidoR)} · faltam <b>{brl(x.falta)}</b></p></header>
        <ol className="divide-y divide-slate-100 text-sm">
          <li className="flex items-center justify-between px-4 py-2.5"><span>Vendas que faltam <span className="text-xs text-slate-400">(÷ ticket {brl(st.ticket)})</span></span><b className="text-lg tabular-nums">{num(x.vendas)}</b></li>
          <li className="flex items-center justify-between px-4 py-2.5"><span>Reuniões a fazer <span className="text-xs text-slate-400">(÷ {st.rv}% fecham)</span></span><b className="text-lg tabular-nums">{num(x.reunioes)}</b></li>
          <li className="flex items-center justify-between px-4 py-2.5"><span>Leads qualificados a trazer <span className="text-xs text-slate-400">(÷ {st.lr}% viram reunião)</span></span><b className="text-lg tabular-nums">{num(x.leads)}</b></li>
          <li className="flex items-center justify-between bg-slate-50 px-4 py-2.5 text-xs text-slate-600"><span>Por dia útil restante ({dias} dias)</span><span><b>{(x.leads / dias).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}</b> leads · <b>{(x.reunioes / dias).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}</b> reuniões · <b>{(x.vendas / dias).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}</b> vendas</span></li>
        </ol>
      </div>)}
    </section>

    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <h2 className="text-sm font-bold">Henrique hoje · meta do dia</h2>
      <p className="mb-3 text-xs text-slate-500">A meta do dia sai da conta reversa da meta acima, dividida pelos dias úteis que faltam. Passou da meta do dia, ele segue para os outros projetos (comunidade, conteúdo).</p>
      <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(200px,1fr))]">
        <Bar label="Leads chamados" value={hoje?.leadsMessaged || 0} goal={Math.max(d.config.lig, alvoDia.leads)} sub={`meta da operação ${d.config.lig}`} />
        <Bar label="Reuniões marcadas" value={sc.meetings} goal={Math.max(1, alvoDia.reunioes)} sub="hoje" />
        <Bar label="Ligações feitas" value={sc.calls} goal={Math.max(d.config.lig, 1)} sub={`${sc.answered} atenderam`} />
        <Bar label="Ligações na agenda" value={agendaHoje} goal={Math.max(agendaHoje, 1)} sub="combinadas com o lead" />
      </div>
      <div className="mt-3 flex flex-wrap gap-2 text-xs">
        <span className={cn("rounded-full px-2.5 py-1 font-semibold", semContato ? "bg-red-100 text-red-700" : "bg-emerald-100 text-emerald-800")}>{semContato ? `${semContato} lead(s) esperando o primeiro contato` : "Nenhum lead esperando primeiro contato"}</span>
        {d.metrics.speed.medianShift != null && <span className="rounded-full bg-slate-100 px-2.5 py-1 font-semibold text-slate-700">Tempo até o 1º contato (mediana): {d.metrics.speed.medianShift} min · meta {d.config.speed} min</span>}
        <span className="rounded-full bg-slate-100 px-2.5 py-1 font-semibold text-slate-700">Vendas no mês: {sc.wonMonth}/{d.config.vendas}</span>
        <span className="rounded-full bg-slate-100 px-2.5 py-1 font-semibold text-slate-700">Reuniões no mês: {sc.meetingsMonth}</span>
      </div>
    </section>
  </div>;
}
