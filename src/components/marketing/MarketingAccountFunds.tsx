import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Wallet } from "lucide-react";
import { apiPost, apiRequest } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { brasiliaDateTime } from "@/lib/marketingLeadDisplay";

type Funds = { accounts: Array<{ id: string; name: string; currency: string | null; availableFunds: number | null }>; warnings: string[]; fetchedAt: string | null; needsSync: boolean };
export default function MarketingAccountFunds() {
  const client = useQueryClient();
  const query = useQuery<Funds>({ queryKey: ["marketing", "account-funds"], queryFn: () => apiRequest("/api/marketing/account-funds", { noCache: true }),
    staleTime: 300000, retry: false, refetchOnWindowFocus: false });
  const sync = useMutation({ mutationFn: () => apiPost("/api/marketing/account-funds/sync"),
    onSuccess: () => client.invalidateQueries({ queryKey: ["marketing", "account-funds"] }) });
  return <section className="rounded-xl border border-slate-200 bg-white p-4 md:p-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900"><Wallet aria-hidden="true" className="h-4 w-4 text-slate-500" />Fundos disponíveis · Meta Ads</h2><p className="mt-1 text-xs text-slate-500">Saldo pré-pago confirmado, quando disponibilizado pela Meta. Leitura do banco de desenvolvimento.</p></div>
      <Button variant="outline" className="min-h-11" disabled={sync.isPending} onClick={() => sync.mutate()}>{sync.isPending && <Loader2 aria-hidden="true" className="mr-2 h-4 w-4 animate-spin" />}Sincronizar saldo Meta</Button>
    </div>
    {(query.isError || sync.isError) && <p role="alert" className="mt-3 text-sm text-amber-800">{query.error?.message || sync.error?.message}</p>}
    {query.data?.needsSync && <p className="mt-3 text-sm text-slate-500">Nenhum saldo sincronizado. Use o botão acima para consultar a Meta e salvar o resultado.</p>}
    {query.data && !query.data.needsSync && <div className="mt-4 space-y-3">
      {!!query.data.warnings.length && <p role="alert" className="text-sm text-amber-800">{query.data.warnings.join(" ")}</p>}
      {query.data.accounts.map((account) => <div key={account.id} className="rounded-lg border border-slate-100 p-4"><h3 className="text-sm font-medium text-slate-900">{account.name}</h3>
        <p className="mt-2 text-xl font-semibold text-slate-900">{account.availableFunds !== null && account.currency ? new Intl.NumberFormat("pt-BR", { style: "currency", currency: account.currency }).format(account.availableFunds) : "Não disponibilizado pela Meta"}</p>
      </div>)}
      <p className="text-xs text-slate-500">Limite de gastos e valores a pagar não são fundos disponíveis e não são usados como saldo. {query.data.fetchedAt && `Sincronizado em ${brasiliaDateTime(query.data.fetchedAt)} (Brasília).`}</p>
    </div>}
  </section>;
}
