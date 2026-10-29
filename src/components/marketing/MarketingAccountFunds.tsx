import { useWarningToasts } from "@/hooks/useWarningToasts";
import { useQuery } from "@tanstack/react-query";
import { HelpButton } from "@/components/HelpDialog";
import { HELP } from "@/lib/sectionHelp";
import { Wallet } from "lucide-react";
import { apiRequest } from "@/lib/api";
import { RefreshButton, UpdatedAgo } from "./MarketingToolbar";

type Funds = { accounts: Array<{ id: string; name: string; currency: string | null; availableFunds: number | null; isPrepay?: boolean | null; remainingLimit?: number | null; spendCap?: number | null; amountDue?: number | null }>; warnings: string[]; fetchedAt: string | null; updatedAt?: string | null; refreshAvailableIn?: number };
const fmt = (v: number, cur: string) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: cur }).format(v);
export default function MarketingAccountFunds() {
  const query = useQuery<Funds>({ queryKey: ["marketing", "account-funds"], queryFn: () => apiRequest("/api/marketing/account-funds", { noCache: true }),
    staleTime: 300000, refetchInterval: 60_000, placeholderData: (prev) => prev, retry: false, refetchOnWindowFocus: false });
  useWarningToasts(query.data?.warnings);
  useWarningToasts(query.isError && query.data ? [(query.error as Error)?.message || "Não foi possível atualizar agora; mostrando o que já está salvo."] : []);
  return <section className="rounded-xl border border-slate-200 bg-white p-4 md:p-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900"><Wallet aria-hidden="true" className="h-4 w-4 text-slate-500" />Fundos disponíveis · Meta Ads<HelpButton title="Fundos disponíveis" help={HELP["mkt.funds"]} /></h2><p className="mt-1 text-xs text-slate-500">Saldo pré-pago confirmado, quando disponibilizado pela Meta.</p></div>
      <div className="flex items-center gap-2"><UpdatedAgo at={query.data?.updatedAt} /><RefreshButton tab="funds" availableIn={query.data?.refreshAvailableIn} /></div>
    </div>
    {query.isError && !query.data && <p role="alert" className="mt-3 text-sm text-amber-800">{query.error?.message}</p>}
    {query.data && <div className="mt-4 space-y-3">
      {query.data.accounts.map((account) => <div key={account.id} className="rounded-lg border border-slate-100 p-4"><h3 className="text-sm font-medium text-slate-900">{account.name}</h3>
        <p className="text-xs text-slate-500">{account.isPrepay ? "Conta pré-paga" : account.isPrepay === false ? "Conta pós-paga (cartão/boleto)" : ""}</p>
        <p className="mt-2 text-xl font-semibold text-slate-900">{account.availableFunds !== null && account.currency ? `Saldo disponível: ${fmt(account.availableFunds, account.currency)}` : "Saldo disponível: não informado pela Meta"}</p>
        {account.remainingLimit != null && account.currency && <p className="mt-1 text-sm text-slate-600">Limite de gastos restante: {fmt(account.remainingLimit, account.currency)} <span className="text-xs text-slate-400">(de {fmt(account.spendCap || 0, account.currency)} — não é dinheiro na conta)</span></p>}
        {account.amountDue != null && account.currency && <p className="mt-1 text-sm text-slate-600">A pagar à Meta: {fmt(account.amountDue, account.currency)}</p>}
      </div>)}
    </div>}
  </section>;
}
