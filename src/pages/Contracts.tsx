import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { apiGet } from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

interface ContractItem {
  id: number;
  storeName: string;
  payerName: string | null;
  billing: "pre_pago" | "mensal";
  kind: string;
  status: string;
  startDate: string;
  endDate: string;
  total: number;
  mrr: number;
  received: number;
  previousContractId: number | null;
  setupFee: number | null;
  notes: string | null;
  plan: Array<{ dueDate: string; amount: number; installment: number; of: number }>;
}

interface Overview {
  day: string;
  summary: {
    activeCount: number;
    activeByBilling: { pre_pago: number; mensal: number };
    mrr: number;
    prepaidCashMonth: number;
    projection: Array<{ days: number; count: number; ticketMedio: number; estimated: number; prepaidNotRenewed: Array<{ id: number; storeName: string; endDate: string; value: number }>; items: Array<{ id: number; storeName: string; billing: string; endDate: string; value: number }> }>;
    endingIn: { d30: number; d60: number; d90: number };
    renewalWindow: Array<{ id: number; storeName: string; endDate: string; value: number }>;
  };
  month: { key: string; received: number; pending: number; overdue: number };
  unlinkedReceipts: number;
  contracts: ContractItem[];
}

const brl = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const date = (value: string) => value.split("-").reverse().join("/");
const BILLING: Record<string, string> = { pre_pago: "Pré-pago", mensal: "Mensal" };
const STATUS_TONE: Record<string, string> = {
  ativo: "bg-emerald-50 text-emerald-700",
  renovado: "bg-blue-50 text-blue-700",
  encerrado: "bg-slate-100 text-slate-600",
  cancelado: "bg-red-50 text-red-700",
};

function Kpi({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Card className="border-slate-200 shadow-sm">
      <CardContent className="p-4">
        <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
        <p className="mt-1 text-2xl font-bold text-slate-900">{value}</p>
        {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
      </CardContent>
    </Card>
  );
}

/** Central · Contratos (somente admin): contratos por loja, MRR e janela de renovação. */
export default function Contracts() {
  const [search, setSearch] = useState("");
  const [projectionDays, setProjectionDays] = useState(30);
  const [openId, setOpenId] = useState<number | null>(null);
  const query = useQuery<Overview>({
    queryKey: ["contracts", "overview", "v1"],
    queryFn: () => apiGet("/api/contracts/overview") as Promise<Overview>,
    staleTime: 60_000,
  });
  const rows = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (query.data?.contracts || [])
      .filter((c) => !term || c.storeName.toLowerCase().includes(term) || (c.payerName || "").toLowerCase().includes(term))
      .sort((a, b) => (a.status === "ativo" ? 0 : 1) - (b.status === "ativo" ? 0 : 1) || a.endDate.localeCompare(b.endDate));
  }, [query.data, search]);

  if (query.isLoading) return <div className="flex min-h-[360px] items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-blue-600" /></div>;
  if (query.isError || !query.data) {
    return <Card className="border-amber-200 bg-amber-50"><CardContent className="p-5 text-sm text-amber-800">{(query.error as Error)?.message || "Erro ao carregar os contratos."}</CardContent></Card>;
  }
  const { summary, month } = query.data;
  const selectedProjection = summary.projection.find((p) => p.days === projectionDays);
  const byId = new Map(query.data.contracts.map((c) => [c.id, c]));

  return (
    <div className="space-y-5 p-4 md:p-6">
      <h1 className="text-lg font-bold text-slate-900">Central · Contratos</h1>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label="MRR (mensais ativos)" value={brl(summary.mrr)} hint={`${summary.activeByBilling.mensal} contratos mensais. Pré-pago não entra no MRR.`} />
        <Kpi label="Contratos ativos" value={String(summary.activeCount)} hint={`${summary.activeByBilling.pre_pago} pré-pagos · ${summary.activeByBilling.mensal} mensais`} />
        <Kpi label={`Pré-pago no mês (${month.key})`} value={brl(summary.prepaidCashMonth)} hint="Receita realizada: entra só no mês em que foi paga." />
        <Kpi label={`Recebido no mês (${month.key})`} value={brl(month.received)} hint={`A receber ${brl(month.pending)} · Vencido ${brl(month.overdue)}${query.data.unlinkedReceipts ? ` · ${query.data.unlinkedReceipts} sem contrato` : ""}`} />
      </div>

      <Card className="border-slate-200 shadow-sm">
        <CardHeader>
          <CardTitle className="text-base">Projeção de renovação</CardTitle>
          <p className="text-xs text-slate-500">Contratos que vencem e ainda não foram renovados. Estimativa = quantidade × ticket médio (MRR ÷ contratos mensais ativos).</p>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            {summary.projection.map((p) => (
              <button key={p.days} type="button" onClick={() => setProjectionDays(p.days)} className={cn("rounded-lg border p-3 text-left", projectionDays === p.days ? "border-blue-400 bg-blue-50" : "border-slate-200")}>
                <p className="text-xs font-medium uppercase text-slate-500">Próximos {p.days} dias</p>
                <p className="mt-1 text-xl font-bold text-slate-900">{brl(p.estimated)}</p>
                <p className="text-xs text-slate-500">{p.count} contratos × ticket médio {brl(p.ticketMedio)}</p>
                <p className="text-[11px] text-slate-400">ticket médio = MRR {brl(summary.mrr)} ÷ {summary.activeByBilling.mensal} mensais ativos</p>
              </button>
            ))}
          </div>
          {selectedProjection && (selectedProjection.items.length ? (
            <ul className="divide-y divide-slate-100 text-sm">
              {selectedProjection.items.map((item) => (
                <li key={item.id} className="flex justify-between gap-2 py-2">
                  <span className="font-medium text-slate-900">{item.storeName} <span className="text-xs font-normal text-slate-500">{BILLING[item.billing]}{item.billing === "pre_pago" ? " · não renovado" : ""}</span></span>
                  <span className="text-slate-600">{date(item.endDate)} · {brl(item.value)}</span>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-slate-400">Nenhum contrato vence nesse prazo.</p>)}
        </CardContent>
      </Card>

      <Card className="border-slate-200 shadow-sm">
        <CardHeader className="gap-2 sm:flex-row sm:items-center sm:justify-between sm:space-y-0">
          <CardTitle className="text-base">Contratos</CardTitle>
          <Input aria-label="Buscar loja ou pagador" placeholder="Buscar loja ou pagador" className="h-9 sm:max-w-xs" value={search} onChange={(event) => setSearch(event.target.value)} />
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-left text-sm">
              <thead className="border-b text-xs uppercase tracking-wide text-slate-400">
                <tr><th className="pb-3 pr-3">Loja</th><th className="pb-3 pr-3">Pagador</th><th className="pb-3 pr-3">Formato</th><th className="pb-3 pr-3">Período</th><th className="pb-3 pr-3 text-right">Valor</th><th className="pb-3 pr-3 text-right">Mensalidade</th><th className="pb-3 pr-3 text-right">Recebido</th><th className="pb-3">Situação</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((c) => {
                  const previous = c.previousContractId ? byId.get(c.previousContractId) : undefined;
                  const open = openId === c.id;
                  return [
                    <tr key={c.id} className="cursor-pointer hover:bg-slate-50" onClick={() => setOpenId(open ? null : c.id)}>
                      <td className="py-3 pr-3 font-semibold text-slate-900">{c.storeName}</td>
                      <td className="py-3 pr-3 text-slate-600">{c.payerName || "—"}</td>
                      <td className="py-3 pr-3">
                        {c.kind === "renovacao" && <span className="mr-1 rounded-full bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700">Renovação</span>}
                        {BILLING[c.billing]}{c.billing === "mensal" ? ` · ${c.plan.length} parcelas` : ""}
                      </td>
                      <td className="py-3 pr-3 text-slate-600">{date(c.startDate)} a {date(c.endDate)}</td>
                      <td className="py-3 pr-3 text-right">{brl(c.total)}</td>
                      <td className="py-3 pr-3 text-right">{c.billing === "mensal" ? brl(c.mrr) : "—"}</td>
                      <td className="py-3 pr-3 text-right">{brl(c.received)}</td>
                      <td className="py-3"><span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", STATUS_TONE[c.status] || "bg-slate-100")}>{c.status}</span></td>
                    </tr>,
                    open && (
                      <tr key={`${c.id}-d`} className="bg-slate-50">
                        <td colSpan={8} className="px-3 py-3 text-xs text-slate-600">
                          {previous && <p>Renova o contrato de {BILLING[previous.billing].toLowerCase()} de {date(previous.startDate)} a {date(previous.endDate)} ({brl(previous.total)}).</p>}
                          {c.setupFee ? <p>Taxa de implantação: {brl(c.setupFee)}.</p> : null}
                          <p>Recebimentos previstos: {c.plan.map((p) => `${date(p.dueDate)} ${brl(p.amount)}`).join(" · ")}</p>
                          {c.notes && <p>Observação: {c.notes}</p>}
                        </td>
                      </tr>
                    ),
                  ];
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-xs text-slate-500">Clique na linha para ver detalhes (contrato anterior, parcelas e observações). Pré-pago = pagamento único adiantado; mensal = projeto com prazo pago em parcelas. Contratos não são excluídos: cancelar exige data e motivo.</p>
        </CardContent>
      </Card>
    </div>
  );
}
