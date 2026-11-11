import { useMemo, useState } from "react";
import { HelpButton } from "@/components/HelpDialog";
import { HELP } from "@/lib/sectionHelp";
import { useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Pencil, Plus } from "lucide-react";
import { apiDelete, apiGet, apiPost, apiPut } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { UpcomingExpirations } from "@/components/contracts/UpcomingExpirations";
import { ContractsListView } from "@/components/contracts/ContractsListView";
import { ContractMovement } from "@/components/contracts/ContractMovement";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

type Format = "TCV" | "MRR";
type Signature = { status: "assinado" | "aguardando" | "recusado" | "sem_documento" | "nao_conectado"; signers: Array<{ name: string | null; signed: boolean }> };

interface ContractRow {
  id: number; storeName: string; mlTokenId: string | null; format: Format; kind: string; status: string; value: number | null;
  startDate: string; endDate: string; previousContractId: number | null; notes: string | null; autentiqueDocumentId: string | null;
  cancelledAt: string | null; cancelReason: string | null;
  renewalNumber: number; renewalOutcome: string | null; renewalOutcomeReason: string | null;
}

interface Screen {
  day: string;
  autentique: { connected: boolean; unlinkedPending: Array<{ id: string; name: string }> };
  counters: { active: number; endingIn30: number; renewedClients: number; awaitingSignature: number | null };
  upcoming: Array<{ id: number; storeName: string; endDate: string; daysRemaining: number }>;
  active: Array<{ id: number; storeName: string; format: Format; kind: string; startDate: string; endDate: string; daysRemaining: number; signature: Signature; renewalNumber: number; renewalOutcome: string | null }>;
  renewals: {
    renewed: Array<{ storeName: string; previousEnd: string; contractId: number; start: string; end: string; format: Format; renewalNumber: number }>;
    notRenewed: Array<{ storeName: string; contractId: number; end: string; format: Format; ended: boolean; daysLeft: number; reason: string | null; marked: boolean }>;
    negotiating: Array<{ storeName: string; contractId: number; end: string; format: Format; daysLeft: number; reason: string | null }>;
    pending: Array<{ storeName: string; contractId: number; end: string; format: Format; daysLeft: number }>;
    renewedClients: number;
    decided: number;
    renewedDecided: number;
    renewalRate: number | null;
  };
  contracts: ContractRow[];
  stores: Array<{ id: string; name: string }>;
}

const date = (value: string) => value.split("-").reverse().join("/");
const SIGNATURE: Record<Signature["status"], { label: string; tone: string }> = {
  assinado: { label: "Assinado", tone: "bg-emerald-50 text-emerald-700" },
  aguardando: { label: "Aguardando assinatura", tone: "bg-amber-50 text-amber-700" },
  recusado: { label: "Recusado", tone: "bg-red-50 text-red-700" },
  sem_documento: { label: "Sem documento", tone: "bg-slate-100 text-slate-600" },
  nao_conectado: { label: "Autentique não conectado", tone: "bg-slate-100 text-slate-500" },
};
const ordinal = (n: number) => `${n}ª renovação`;
const VIEW_TITLE: Record<string, string> = { contratos: "Contratos", ativos: "Ativos", renovacoes: "Renovações", "em-negociacao": "Em negociação" };
const selectClass = "flex h-9 w-full rounded-md border border-input bg-background px-2 text-sm";

function Counter({ label, value, help }: { label: string; value: string | number; help?: string }) {
  return (
    <Card className="min-w-0 border-slate-200 shadow-sm">
      <CardContent className="p-4">
        <div className="flex items-start justify-between gap-1"><p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p><HelpButton title={label} help={help ? HELP[help] : undefined} className="-mr-2 -mt-1" /></div>
        <p className="mt-1 whitespace-nowrap font-bold leading-tight text-slate-900 [font-size:clamp(1.05rem,1.6vw,1.5rem)]">{value}</p>
      </CardContent>
    </Card>
  );
}

type FormState = { id?: number; mlTokenId: string; format: Format; value: string; startDate: string; endDate: string; kind: "novo" | "renovacao"; previousContractId: string; notes: string; autentiqueDocumentId: string };
const EMPTY: FormState = { mlTokenId: "", format: "MRR", value: "", startDate: "", endDate: "", kind: "novo", previousContractId: "", notes: "", autentiqueDocumentId: "" };

/** Central · Contratos (somente admin): ativos, renovações, cadastro e assinatura. Sem financeiro. */
export default function Contracts() {
  const { view = "contratos" } = useParams();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const query = useQuery<Screen>({ queryKey: ["contracts", "screen", "v1"], queryFn: () => apiGet("/api/contracts/screen") as Promise<Screen>, staleTime: 60_000 });
  const [form, setForm] = useState<FormState | null>(null);
  const [cancelling, setCancelling] = useState<{ id: number; name: string; date: string; reason: string } | null>(null);
  const [deleting, setDeleting] = useState<{ id: number; name: string; typed: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [churn, setChurn] = useState<{ id: number; name: string; reason: string } | null>(null);
  const data = query.data;
  const byId = useMemo(() => new Map((data?.contracts || []).map((c) => [c.id, c])), [data]);

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["contracts"] });
  const run = async (action: () => Promise<unknown>, ok: string) => {
    try {
      setSaving(true);
      await action();
      toast({ title: ok });
      await refresh();
      return true;
    } catch (error: unknown) {
      toast({ title: "Não foi possível salvar", description: error instanceof Error ? error.message : "", variant: "destructive" });
      return false;
    } finally {
      setSaving(false);
    }
  };

  const openEdit = (id: number) => {
    const c = byId.get(id);
    if (!c) return;
    setForm({ id: c.id, mlTokenId: c.mlTokenId || "", format: c.format, value: c.value === null ? "" : String(c.value), startDate: c.startDate, endDate: c.endDate, kind: c.kind === "renovacao" ? "renovacao" : "novo", previousContractId: c.previousContractId ? String(c.previousContractId) : "", notes: c.notes || "", autentiqueDocumentId: c.autentiqueDocumentId || "" });
  };

  const submit = async () => {
    if (!form) return;
    const store = data?.stores.find((s) => s.id === form.mlTokenId);
    const current = form.id ? byId.get(form.id) : undefined;
    const body = { ...form, storeName: store?.name || current?.storeName, value: Number(form.value), previousContractId: form.previousContractId ? Number(form.previousContractId) : null };
    const ok = await run(() => (form.id ? apiPut(`/api/contracts/${form.id}`, body) : apiPost("/api/contracts", body)), form.id ? "Contrato atualizado" : "Contrato cadastrado");
    if (ok) setForm(null);
  };

  const setOutcome = (id: number, outcome: string | null, reason?: string) =>
    run(() => apiPost(`/api/contracts/${id}/renewal-outcome`, { outcome, reason }), outcome === "nao_renovado" ? "Marcado como não renovado" : outcome ? "Marcado como em negociação" : "Desfecho removido");

  if (query.isLoading) return <div className="flex min-h-[360px] items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-blue-600" /></div>;
  if (query.isError || !data) return <Card className="m-4 border-amber-200 bg-amber-50"><CardContent className="p-5 text-sm text-amber-800">{(query.error as Error)?.message || "Erro ao carregar os contratos."}</CardContent></Card>;

  const previousOptions = data.contracts.filter((c) => c.id !== form?.id && (!form?.mlTokenId || c.mlTokenId === form.mlTokenId));

  return (
    <div className="space-y-5 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-lg font-bold text-slate-900">Jurídico · {VIEW_TITLE[view] || "Contratos"}</h1>
        <Button type="button" onClick={() => setForm({ ...EMPTY })}><Plus className="mr-1 h-4 w-4" />Novo contrato</Button>
      </div>

      {view === "ativos" && (
        <div className="space-y-5">
          <UpcomingExpirations
            items={data.upcoming.map((u) => ({ key: String(u.id), name: u.storeName, endDate: new Date(`${u.endDate}T12:00:00`), daysRemaining: u.daysRemaining }))}
            onSelect={(key) => openEdit(Number(key))}
          />
          <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(170px,1fr))]">
            <Counter help="jur.active" label="Ativos" value={data.counters.active} />
            <Counter help="jur.ending30" label="Vencem em 30 dias" value={data.counters.endingIn30} />
            <Counter help="jur.renewedClients" label="Clientes que renovaram" value={data.counters.renewedClients} />
            <Counter help="jur.awaiting" label="Aguardando assinatura" value={data.counters.awaitingSignature === null ? "Autentique não conectado" : data.counters.awaitingSignature} />
          </div>
          <Card className="min-w-0 border-slate-200 shadow-sm">
            <CardContent className="pt-5">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-left text-sm">
                  <thead className="border-b text-xs uppercase tracking-wide text-slate-400">
                    <tr><th className="pb-3 pr-3">Cliente</th><th className="pb-3 pr-3">Formato</th><th className="pb-3 pr-3">Início</th><th className="pb-3 pr-3">Fim</th><th className="pb-3 pr-3">Dias restantes</th><th className="pb-3 pr-3">Assinatura</th><th className="pb-3" /></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.active.map((c) => (
                      <tr key={c.id}>
                        <td className="py-3 pr-3 font-semibold text-slate-900">{c.storeName}{c.renewalNumber > 0 && <Badge variant="outline" className="ml-2">{ordinal(c.renewalNumber)}</Badge>}{c.renewalOutcome === "em_negociacao" && <Badge variant="outline" className="ml-2 border-amber-300 text-amber-700">Em negociação</Badge>}</td>
                        <td className="py-3 pr-3">{c.format}</td>
                        <td className="py-3 pr-3">{date(c.startDate)}</td>
                        <td className="py-3 pr-3">{date(c.endDate)}</td>
                        <td className="py-3 pr-3"><Badge variant={c.daysRemaining <= 7 ? "destructive" : "outline"}>{c.daysRemaining === 0 ? "vence hoje" : `${c.daysRemaining} dias`}</Badge></td>
                        <td className="py-3 pr-3"><span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", SIGNATURE[c.signature.status].tone)}>{SIGNATURE[c.signature.status].label}</span></td>
                        <td className="py-3 text-right"><Button type="button" variant="ghost" size="icon" aria-label={`Editar contrato de ${c.storeName}`} onClick={() => openEdit(c.id)}><Pencil className="h-4 w-4" /></Button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {view === "renovacoes" && (
        <div className="space-y-5">
          <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(170px,1fr))]">
            <Counter help="jur.renewalRate" label="Taxa de renovação" value={data.renewals.renewalRate === null ? "—" : `${data.renewals.renewalRate}%`} />
            <Counter help="jur.renewedOf" label="Renovaram" value={`${data.renewals.renewedDecided} de ${data.renewals.decided}`} />
            <Counter help="jur.negotiating" label="Em negociação" value={data.renewals.negotiating.length} />
            <Counter help="jur.pending" label="A decidir (30 dias)" value={data.renewals.pending.length} />
          </div>
          <p className="text-xs text-slate-500">A taxa só considera contratos já decididos: os que renovaram e os que terminaram sem renovar (ou foram marcados como não renovados). Em negociação e a decidir não entram ainda.</p>
          <div className="grid gap-5 lg:grid-cols-2">
            <Card className="min-w-0 border-slate-200 shadow-sm">
              <CardHeader><CardTitle className="flex items-center gap-1 text-base">Renovados<HelpButton title="Renovados" help={HELP["jur.renewedList"]} /></CardTitle></CardHeader>
              <CardContent>
                {data.renewals.renewed.length ? (
                  <ul className="divide-y divide-slate-100 text-sm">
                    {data.renewals.renewed.map((r) => (
                      <li key={r.contractId} className="py-2">
                        <p className="font-medium text-slate-900">{r.storeName} <Badge variant="outline" className="ml-1">{ordinal(r.renewalNumber)}</Badge></p>
                        <p className="text-xs text-slate-500">Terminou em {date(r.previousEnd)} → novo contrato {r.format} de {date(r.start)} a {date(r.end)}</p>
                      </li>
                    ))}
                  </ul>
                ) : <p className="text-sm text-slate-400">Nenhuma renovação registrada.</p>}
              </CardContent>
            </Card>
            <Card className="min-w-0 border-slate-200 shadow-sm">
              <CardHeader><CardTitle className="flex items-center gap-1 text-base">Não renovados<HelpButton title="Não renovados" help={HELP["jur.notRenewedList"]} /></CardTitle><p className="text-xs text-slate-500">Terminaram sem novo contrato, ou foram marcados como não renovados.</p></CardHeader>
              <CardContent>
                {data.renewals.notRenewed.length ? (
                  <ul className="divide-y divide-slate-100 text-sm">
                    {data.renewals.notRenewed.map((r) => (
                      <li key={r.contractId} className="py-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-slate-900">{r.storeName} <span className="text-xs font-normal text-slate-500">{r.format}</span></span>
                          <span className="text-xs text-slate-600">{date(r.end)} · {r.ended ? "terminou" : `${r.daysLeft} dias`}</span>
                        </div>
                        {r.reason && <p className="text-xs text-slate-500">Motivo: {r.reason}</p>}
                        {r.marked && <button type="button" className="text-xs text-blue-600 hover:underline" onClick={() => setOutcome(r.contractId, null)}>Desfazer</button>}
                      </li>
                    ))}
                  </ul>
                ) : <p className="text-sm text-slate-400">Nenhum contrato nessa situação.</p>}
              </CardContent>
            </Card>
            <Card className="min-w-0 border-slate-200 shadow-sm">
              <CardHeader><CardTitle className="flex items-center gap-1 text-base">A decidir<HelpButton title="A decidir" help={HELP["jur.pending"]} /></CardTitle><p className="text-xs text-slate-500">Terminam em até 30 dias, sem novo contrato. Para renovar, cadastre o novo contrato como "Renovação".</p></CardHeader>
              <CardContent>
                {data.renewals.pending.length ? (
                  <ul className="divide-y divide-slate-100 text-sm">
                    {data.renewals.pending.map((r) => (
                      <li key={r.contractId} className="flex flex-wrap items-center justify-between gap-2 py-2">
                        <span className="font-medium text-slate-900">{r.storeName} <span className="text-xs font-normal text-slate-500">{r.format} · {date(r.end)} · {r.daysLeft} dias</span></span>
                        <span className="flex gap-2">
                          <Button type="button" size="sm" variant="outline" onClick={() => setOutcome(r.contractId, "em_negociacao")}>Em negociação</Button>
                          <Button type="button" size="sm" variant="outline" onClick={() => setChurn({ id: r.contractId, name: r.storeName, reason: "" })}>Não renovou</Button>
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : <p className="text-sm text-slate-400">Nada a decidir nos próximos 30 dias.</p>}
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {view === "em-negociacao" && (
        <div className="grid gap-5 lg:grid-cols-2">
            <Card className="min-w-0 border-slate-200 shadow-sm">
              <CardHeader><CardTitle className="flex items-center gap-1 text-base">Em negociação<HelpButton title="Em negociação" help={HELP["jur.negotiating"]} /></CardTitle><p className="text-xs text-slate-500">Ainda não renovaram; não contam como renovados.</p></CardHeader>
              <CardContent>
                {data.renewals.negotiating.length ? (
                  <ul className="divide-y divide-slate-100 text-sm">
                    {data.renewals.negotiating.map((r) => (
                      <li key={r.contractId} className="flex flex-wrap items-center justify-between gap-2 py-2">
                        <span className="font-medium text-slate-900">{r.storeName} <span className="text-xs font-normal text-slate-500">{r.format} · {date(r.end)}</span></span>
                        <span className="flex gap-2">
                          <Button type="button" size="sm" variant="outline" onClick={() => setChurn({ id: r.contractId, name: r.storeName, reason: "" })}>Não renovou</Button>
                          <Button type="button" size="sm" variant="ghost" onClick={() => setOutcome(r.contractId, null)}>Tirar</Button>
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : <p className="text-sm text-slate-400">Nenhum contrato em negociação.</p>}
              </CardContent>
            </Card>
        </div>
      )}

      {view === "contratos" && (
        <div className="space-y-4">
          <ContractMovement contracts={data.contracts} />
          <ContractsListView contracts={data.contracts} onEdit={openEdit} />
        </div>
      )}

      <Dialog open={form !== null} onOpenChange={(open) => !open && setForm(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{form?.id ? "Editar contrato" : "Novo contrato"}</DialogTitle>
            <DialogDescription>TCV = pago inteiro no início. MRR = pago mês a mês. Data de fim obrigatória.</DialogDescription>
          </DialogHeader>
          {form && (
            <div className="space-y-3">
              {form.id && (() => {
                const store = byId.get(form.id)?.storeName;
                const history = data.contracts.filter((c) => c.storeName === store).sort((a, b) => a.startDate.localeCompare(b.startDate));
                return history.length > 1 ? (
                  <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
                    <p className="mb-1 font-semibold text-slate-800">Histórico do cliente</p>
                    <ol className="space-y-1">
                      {history.map((h) => <li key={h.id}>{date(h.startDate)} a {date(h.endDate)} · {h.format}{h.renewalNumber ? ` · ${ordinal(h.renewalNumber)}` : " · contrato inicial"} · {h.status}</li>)}
                    </ol>
                  </div>
                ) : null;
              })()}
              <div><Label htmlFor="c-store">Cliente</Label>
                <select id="c-store" className={selectClass} value={form.mlTokenId} onChange={(e) => setForm({ ...form, mlTokenId: e.target.value })}>
                  <option value="">{form.id ? byId.get(form.id)?.storeName || "Escolha" : "Escolha o cliente"}</option>
                  {data.stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div><Label htmlFor="c-format">Formato</Label>
                  <select id="c-format" className={selectClass} value={form.format} onChange={(e) => setForm({ ...form, format: e.target.value as Format })}><option value="TCV">TCV</option><option value="MRR">MRR</option></select>
                </div>
                <div><Label htmlFor="c-value">{form.format === "TCV" ? "Valor do contrato (R$)" : "Valor mensal (R$)"}</Label><Input id="c-value" type="number" min={0} step="0.01" value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} /></div>
                <div><Label htmlFor="c-start">Início</Label><Input id="c-start" type="date" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} /></div>
                <div><Label htmlFor="c-end">Fim</Label><Input id="c-end" type="date" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} /></div>
              </div>
              <div><Label htmlFor="c-kind">Tipo</Label>
                <select id="c-kind" className={selectClass} value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as FormState["kind"] })}><option value="novo">Novo</option><option value="renovacao">Renovação</option></select>
              </div>
              {form.kind === "renovacao" && (
                <div><Label htmlFor="c-prev">Contrato anterior</Label>
                  <select id="c-prev" className={selectClass} value={form.previousContractId} onChange={(e) => setForm({ ...form, previousContractId: e.target.value })}>
                    <option value="">Escolha o contrato que está sendo renovado</option>
                    {previousOptions.map((c) => <option key={c.id} value={c.id}>{c.storeName} · {c.format} · {date(c.startDate)} a {date(c.endDate)}</option>)}
                  </select>
                </div>
              )}
              <div><Label htmlFor="c-doc">Documento no Autentique (id)</Label><Input id="c-doc" value={form.autentiqueDocumentId} placeholder={data.autentique.connected ? "" : "Autentique não conectado"} onChange={(e) => setForm({ ...form, autentiqueDocumentId: e.target.value })} /></div>
              <div><Label htmlFor="c-notes">Observação</Label><Textarea id="c-notes" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
              <div className="flex flex-wrap justify-between gap-2 pt-2">
                {form.id && byId.get(form.id)?.status !== "cancelado" ? (
                  <Button type="button" variant="outline" className="text-red-600" onClick={() => { setCancelling({ id: form.id!, name: byId.get(form.id!)?.storeName || "", date: "", reason: "" }); setForm(null); }}>Cancelar contrato</Button>
                ) : form.id ? (
                  <Button type="button" variant="outline" className="text-red-600" onClick={() => { setDeleting({ id: form.id!, name: byId.get(form.id!)?.storeName || "", typed: "" }); setForm(null); }}>Excluir contrato</Button>
                ) : <span />}
                <Button type="button" onClick={submit} disabled={saving}>{saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Salvar</Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={churn !== null} onOpenChange={(open) => !open && setChurn(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Não renovou · {churn?.name}</DialogTitle>
            <DialogDescription>Fica registrado como não renovado (churn) e entra na taxa de renovação.</DialogDescription>
          </DialogHeader>
          {churn && (
            <div className="space-y-3">
              <div><Label htmlFor="ch-reason">Motivo</Label><Textarea id="ch-reason" value={churn.reason} onChange={(e) => setChurn({ ...churn, reason: e.target.value })} /></div>
              <div className="flex justify-end"><Button type="button" disabled={saving || !churn.reason.trim()} onClick={async () => { if (await setOutcome(churn.id, "nao_renovado", churn.reason)) setChurn(null); }}>Confirmar</Button></div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={deleting !== null} onOpenChange={(open) => !open && setDeleting(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Excluir contrato · {deleting?.name}</DialogTitle>
            <DialogDescription>
              Para contrato de teste ou lançado por engano. Some da lista, das entradas e saídas e dos números, e não dá para desfazer.
              Só é possível em contrato cancelado, sem recebimento ou lançamento no financeiro e que não foi renovado.
            </DialogDescription>
          </DialogHeader>
          {deleting && (
            <div className="space-y-3">
              <div><Label htmlFor="del-confirm">Para confirmar, digite EXCLUIR</Label><Input id="del-confirm" autoComplete="off" value={deleting.typed} onChange={(e) => setDeleting({ ...deleting, typed: e.target.value })} /></div>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="ghost" onClick={() => setDeleting(null)}>Voltar</Button>
                <Button type="button" variant="destructive" disabled={saving || deleting.typed.trim().toUpperCase() !== "EXCLUIR"} onClick={async () => { if (await run(() => apiDelete(`/api/contracts/${deleting.id}`), "Contrato excluído")) setDeleting(null); }}>Excluir de vez</Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={cancelling !== null} onOpenChange={(open) => !open && setCancelling(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Cancelar contrato · {cancelling?.name}</DialogTitle>
            <DialogDescription>O contrato não é excluído: fica como cancelado, com data e motivo.</DialogDescription>
          </DialogHeader>
          {cancelling && (
            <div className="space-y-3">
              <div><Label htmlFor="x-date">Data do cancelamento</Label><Input id="x-date" type="date" value={cancelling.date} onChange={(e) => setCancelling({ ...cancelling, date: e.target.value })} /></div>
              <div><Label htmlFor="x-reason">Motivo</Label><Textarea id="x-reason" value={cancelling.reason} onChange={(e) => setCancelling({ ...cancelling, reason: e.target.value })} /></div>
              <div className="flex justify-end"><Button type="button" variant="destructive" disabled={saving} onClick={async () => { if (await run(() => apiPost(`/api/contracts/${cancelling.id}/cancel`, { date: cancelling.date, reason: cancelling.reason }), "Contrato cancelado")) setCancelling(null); }}>Confirmar cancelamento</Button></div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
