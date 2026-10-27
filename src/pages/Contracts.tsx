import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Pencil, Plus } from "lucide-react";
import { apiGet, apiPost, apiPut } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { UpcomingExpirations } from "@/components/contracts/UpcomingExpirations";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

type Format = "TCV" | "MRR";
type Signature = { status: "assinado" | "aguardando" | "recusado" | "sem_documento" | "nao_conectado"; signers: Array<{ name: string | null; signed: boolean }> };

interface ContractRow {
  id: number; storeName: string; mlTokenId: string | null; format: Format; kind: string; status: string; value: number | null;
  startDate: string; endDate: string; previousContractId: number | null; notes: string | null; autentiqueDocumentId: string | null;
  cancelledAt: string | null; cancelReason: string | null;
}

interface Screen {
  day: string;
  autentique: { connected: boolean; unlinkedPending: Array<{ id: string; name: string }> };
  counters: { active: number; endingIn30: number; renewedClients: number; awaitingSignature: number | null };
  upcoming: Array<{ id: number; storeName: string; endDate: string; daysRemaining: number }>;
  active: Array<{ id: number; storeName: string; format: Format; kind: string; startDate: string; endDate: string; daysRemaining: number; signature: Signature }>;
  renewals: {
    renewed: Array<{ storeName: string; previousEnd: string; contractId: number; start: string; end: string; format: Format }>;
    notRenewed: Array<{ storeName: string; contractId: number; end: string; format: Format; ended: boolean; daysLeft: number }>;
    renewedClients: number;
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
const selectClass = "flex h-9 w-full rounded-md border border-input bg-background px-2 text-sm";

function Counter({ label, value }: { label: string; value: string | number }) {
  return (
    <Card className="border-slate-200 shadow-sm">
      <CardContent className="p-4">
        <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
        <p className="mt-1 text-2xl font-bold text-slate-900">{value}</p>
      </CardContent>
    </Card>
  );
}

type FormState = { id?: number; mlTokenId: string; format: Format; value: string; startDate: string; endDate: string; kind: "novo" | "renovacao"; previousContractId: string; notes: string; autentiqueDocumentId: string };
const EMPTY: FormState = { mlTokenId: "", format: "MRR", value: "", startDate: "", endDate: "", kind: "novo", previousContractId: "", notes: "", autentiqueDocumentId: "" };

/** Central · Contratos (somente admin): ativos, renovações, cadastro e assinatura. Sem financeiro. */
export default function Contracts() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const query = useQuery<Screen>({ queryKey: ["contracts", "screen", "v1"], queryFn: () => apiGet("/api/contracts/screen") as Promise<Screen>, staleTime: 60_000 });
  const [form, setForm] = useState<FormState | null>(null);
  const [cancelling, setCancelling] = useState<{ id: number; name: string; date: string; reason: string } | null>(null);
  const [saving, setSaving] = useState(false);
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

  if (query.isLoading) return <div className="flex min-h-[360px] items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-blue-600" /></div>;
  if (query.isError || !data) return <Card className="m-4 border-amber-200 bg-amber-50"><CardContent className="p-5 text-sm text-amber-800">{(query.error as Error)?.message || "Erro ao carregar os contratos."}</CardContent></Card>;

  const previousOptions = data.contracts.filter((c) => c.id !== form?.id && (!form?.mlTokenId || c.mlTokenId === form.mlTokenId));

  return (
    <div className="space-y-5 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-lg font-bold text-slate-900">Central · Contratos</h1>
        <Button type="button" onClick={() => setForm({ ...EMPTY })}><Plus className="mr-1 h-4 w-4" />Novo contrato</Button>
      </div>

      <Tabs defaultValue="ativos">
        <TabsList>
          <TabsTrigger value="ativos">Ativos</TabsTrigger>
          <TabsTrigger value="renovacoes">Renovações</TabsTrigger>
        </TabsList>

        <TabsContent value="ativos" className="space-y-5">
          <UpcomingExpirations
            items={data.upcoming.map((u) => ({ key: String(u.id), name: u.storeName, endDate: new Date(`${u.endDate}T12:00:00`), daysRemaining: u.daysRemaining }))}
            onSelect={(key) => openEdit(Number(key))}
          />
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Counter label="Ativos" value={data.counters.active} />
            <Counter label="Vencem em 30 dias" value={data.counters.endingIn30} />
            <Counter label="Clientes que renovaram" value={data.counters.renewedClients} />
            <Counter label="Aguardando assinatura" value={data.counters.awaitingSignature === null ? "Autentique não conectado" : data.counters.awaitingSignature} />
          </div>
          <Card className="border-slate-200 shadow-sm">
            <CardContent className="pt-5">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-left text-sm">
                  <thead className="border-b text-xs uppercase tracking-wide text-slate-400">
                    <tr><th className="pb-3 pr-3">Cliente</th><th className="pb-3 pr-3">Formato</th><th className="pb-3 pr-3">Início</th><th className="pb-3 pr-3">Fim</th><th className="pb-3 pr-3">Dias restantes</th><th className="pb-3 pr-3">Assinatura</th><th className="pb-3" /></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.active.map((c) => (
                      <tr key={c.id}>
                        <td className="py-3 pr-3 font-semibold text-slate-900">{c.storeName}{c.kind === "renovacao" && <Badge variant="outline" className="ml-2">Renovação</Badge>}</td>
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
        </TabsContent>

        <TabsContent value="renovacoes" className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-3">
            <Counter label="Renovados" value={data.renewals.renewed.length} />
            <Counter label="Não renovados" value={data.renewals.notRenewed.length} />
            <Counter label="Taxa de renovação" value={data.renewals.renewalRate === null ? "—" : `${data.renewals.renewalRate}%`} />
          </div>
          <div className="grid gap-5 lg:grid-cols-2">
            <Card className="border-slate-200 shadow-sm">
              <CardHeader><CardTitle className="text-base">Renovados</CardTitle></CardHeader>
              <CardContent>
                {data.renewals.renewed.length ? (
                  <ul className="divide-y divide-slate-100 text-sm">
                    {data.renewals.renewed.map((r) => (
                      <li key={r.contractId} className="py-2">
                        <p className="font-medium text-slate-900">{r.storeName}</p>
                        <p className="text-xs text-slate-500">Terminou em {date(r.previousEnd)} → novo contrato {r.format} de {date(r.start)} a {date(r.end)}</p>
                      </li>
                    ))}
                  </ul>
                ) : <p className="text-sm text-slate-400">Nenhuma renovação registrada.</p>}
              </CardContent>
            </Card>
            <Card className="border-slate-200 shadow-sm">
              <CardHeader><CardTitle className="text-base">Não renovados</CardTitle><p className="text-xs text-slate-500">Terminaram ou terminam em até 30 dias sem um novo contrato.</p></CardHeader>
              <CardContent>
                {data.renewals.notRenewed.length ? (
                  <ul className="divide-y divide-slate-100 text-sm">
                    {data.renewals.notRenewed.map((r) => (
                      <li key={r.contractId} className="flex items-center justify-between gap-2 py-2">
                        <span className="font-medium text-slate-900">{r.storeName} <span className="text-xs font-normal text-slate-500">{r.format}</span></span>
                        <span className="text-xs text-slate-600">{date(r.end)} · {r.ended ? "terminou" : `${r.daysLeft} dias`}</span>
                      </li>
                    ))}
                  </ul>
                ) : <p className="text-sm text-slate-400">Nenhum contrato nessa situação.</p>}
              </CardContent>
            </Card>
          </div>
        </TabsContent>
      </Tabs>

      <Dialog open={form !== null} onOpenChange={(open) => !open && setForm(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{form?.id ? "Editar contrato" : "Novo contrato"}</DialogTitle>
            <DialogDescription>TCV = pago inteiro no início. MRR = pago mês a mês. Data de fim obrigatória.</DialogDescription>
          </DialogHeader>
          {form && (
            <div className="space-y-3">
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
                ) : <span />}
                <Button type="button" onClick={submit} disabled={saving}>{saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Salvar</Button>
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
