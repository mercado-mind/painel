import { useQuery } from "@tanstack/react-query";
import { Loader2, Wallet } from "lucide-react";
import { apiRequest } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { brasiliaDateTime } from "@/lib/marketingLeadDisplay";

type Funds = { accounts: Array<{ id: string; name: string; currency: string | null; isPrepay: boolean | null; availableFunds: number | null; amountDue: number | null; spendCap: number | null; remainingLimit: number | null; notice: string }>; warnings: string[]; note: string; fetchedAt: string };
const money = (value: number | null, currency: string | null) => value === null || !currency ? "Não informado" : new Intl.NumberFormat("pt-BR", { style: "currency", currency }).format(value);

export default function MarketingAccountFunds() {
  const query = useQuery<Funds>({ queryKey: ["marketing", "account-funds"], queryFn: () => apiRequest("/api/marketing/account-funds", { noCache: true }),
    enabled: false, staleTime: 300000, retry: false, refetchOnWindowFocus: false });
  return <section className="rounded-xl border border-slate-200 bg-white p-4 md:p-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900"><Wallet aria-hidden="true" className="h-4 w-4 text-slate-500" />Saldo e cobrança · Meta Ads</h2><p className="mt-1 text-xs text-slate-500">Consulta por conta de anúncios, independente do período e dos filtros de leads.</p></div>
      <Button variant="outline" className="min-h-11" disabled={query.isFetching} onClick={() => query.refetch()}>{query.isFetching && <Loader2 aria-hidden="true" className="mr-2 h-4 w-4 animate-spin" />}{query.data ? "Atualizar saldo Meta" : "Consultar saldo Meta"}</Button>
    </div>
    {query.isError && <p role="alert" className="mt-3 text-sm text-amber-800">{query.error.message}</p>}
    {query.data && <div className="mt-4 space-y-3">
      {!!query.data.warnings.length && <p role="alert" className="text-sm text-amber-800">{query.data.warnings.join(" ")}</p>}
      {query.data.accounts.map((account) => <div key={account.id} className="rounded-lg border border-slate-100 p-4">
        <h3 className="text-sm font-medium text-slate-900">{account.name} <span className="font-normal text-slate-500">· {account.isPrepay === true ? "Pré-paga" : account.isPrepay === false ? "Pós-paga" : "Tipo não informado"}</span></h3>
        <dl className="mt-3 grid gap-4 sm:grid-cols-3">{[["Saldo disponível para anúncios", account.availableFunds], ["Valor a pagar", account.amountDue], ["Limite de gastos restante", account.remainingLimit]].map(([label, value]) => <div key={String(label)}><dt className="text-xs text-slate-500">{label}</dt><dd className="mt-1 text-sm font-semibold text-slate-900">{money(value as number | null, account.currency)}</dd></div>)}</dl>
        <p className="mt-3 text-xs text-slate-500">{account.notice}</p>
      </div>)}
      <p className="text-xs text-slate-500">{query.data.note} Atualizado em {brasiliaDateTime(query.data.fetchedAt)} (Brasília). Cache de até cinco minutos.</p>
    </div>}
  </section>;
}
