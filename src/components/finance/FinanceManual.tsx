import { useState } from "react";
import { ArrowDownCircle, ArrowUpCircle, Pencil, Trash2 } from "lucide-react";
import { apiDelete, apiPost, apiPut } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CardFields, ENTRY_METHODS, costTypeSelect, methodSelect, selectClass, usePaymentMethods, useSaver } from "./PaymentsCostsViews";

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const date = (d: string | null) => (d ? d.slice(0, 10).split("-").reverse().join("/") : "—");
const today = () => new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);

export interface OpenInvoice { id: number; client: string | null; dueDate: string | null; amount: number; status: string }

/** Entrada manual (opcionalmente ligada a uma cobrança em aberto do Asaas). */
export function ManualEntryButton({ invoices }: { invoices: OpenInvoice[] }) {
  const { saving, run } = useSaver();
  const blank = { date: today(), amount: "", clientName: "", contractModel: "", paymentMethod: "Pix", receiptId: "", notes: "" };
  const [form, setForm] = useState<typeof blank | null>(null);
  const pick = (id: string) => {
    const inv = invoices.find((i) => String(i.id) === id);
    setForm((f) => f && ({ ...f, receiptId: id, ...(inv ? { amount: String(inv.amount), clientName: inv.client || f.clientName } : {}) }));
  };
  const save = async () => {
    if (!form) return;
    const body = { ...form, amount: Number(form.amount), receiptId: form.receiptId ? Number(form.receiptId) : null };
    if (await run(() => apiPost("/api/finance/entries", body), "Entrada registrada")) setForm(null);
  };
  return (
    <>
      <Button type="button" size="sm" onClick={() => setForm(blank)}><ArrowDownCircle className="mr-1 h-4 w-4" />Entrada manual</Button>
      <Dialog open={form !== null} onOpenChange={(open) => !open && setForm(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader><DialogTitle>Entrada manual</DialogTitle><DialogDescription>Se for o pagamento de uma fatura do Asaas, escolha a fatura: ela sai de "em aberto".</DialogDescription></DialogHeader>
          {form && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2"><Label>Fatura / pagamento (opcional)</Label>
                <select className={selectClass} value={form.receiptId} onChange={(e) => pick(e.target.value)}>
                  <option value="">Sem vínculo</option>
                  {invoices.map((i) => <option key={i.id} value={i.id}>{i.client || "—"} · {date(i.dueDate)} · {brl(i.amount)}{i.status === "vencido" ? " (vencida)" : ""}</option>)}
                </select>
              </div>
              <div><Label htmlFor="me-date">Data</Label><Input id="me-date" type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></div>
              <div><Label htmlFor="me-amount">Valor (R$)</Label><Input id="me-amount" type="number" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></div>
              <div className="sm:col-span-2"><Label htmlFor="me-client">Cliente</Label><Input id="me-client" value={form.clientName} onChange={(e) => setForm({ ...form, clientName: e.target.value })} /></div>
              <div><Label>Formato</Label><select className={selectClass} value={form.contractModel} onChange={(e) => setForm({ ...form, contractModel: e.target.value })}><option value="">—</option><option>MRR</option><option>TCV</option></select></div>
              {methodSelect(form.paymentMethod, (v) => setForm({ ...form, paymentMethod: v }), ENTRY_METHODS)}
              <div className="sm:col-span-2"><Label htmlFor="me-notes">Observação</Label><Input id="me-notes" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
              <div className="flex justify-end sm:col-span-2"><Button type="button" disabled={saving} onClick={save}>Salvar</Button></div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Saída manual = gasto avulso (o mesmo cadastro da aba Custos). */
export function ManualExitButton({ month }: { month: string }) {
  const { saving, run } = useSaver();
  const { methods, cards } = usePaymentMethods();
  const blank = { costType: "", date: today().startsWith(month) ? today() : `${month}-01`, description: "", category: "", costClass: "operacao", value: "", status: "pago", paymentMethod: "Pix", fundingSource: "Caixa", notes: "", installments: "1", paymentDate: "", paymentDateManual: false };
  const [form, setForm] = useState<typeof blank | null>(null);
  const isCard = Boolean(form && cards.some((c) => c.method === form.paymentMethod));
  const field = (key: "date" | "description" | "category" | "value" | "notes", label: string, type = "text") => form && (
    <div><Label htmlFor={`mx-${key}`}>{label}</Label><Input id={`mx-${key}`} type={type} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} /></div>
  );
  return (
    <>
      <Button type="button" size="sm" variant="outline" onClick={() => setForm(blank)}><ArrowUpCircle className="mr-1 h-4 w-4" />Saída manual</Button>
      <Dialog open={form !== null} onOpenChange={(open) => !open && setForm(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader><DialogTitle>Saída manual</DialogTitle><DialogDescription>Entra como gasto avulso (aparece também em Custos).</DialogDescription></DialogHeader>
          {form && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">{field("description", "Descrição")}</div>
              {costTypeSelect(form.costType, (v) => setForm({ ...form, costType: v }))}
              {field("date", isCard ? "Data da compra" : "Data", "date")}
              {field("value", isCard ? "Valor total (R$)" : "Valor (R$)", "number")}
              {field("category", "Categoria")}
              <div><Label>Tipo</Label><select className={selectClass} value={form.costClass} onChange={(e) => setForm({ ...form, costClass: e.target.value })}><option value="operacao">Operação</option><option value="crescimento">Crescimento</option><option value="protecao">Proteção</option></select></div>
              <div><Label>Fonte do dinheiro</Label><select className={selectClass} value={form.fundingSource} onChange={(e) => setForm({ ...form, fundingSource: e.target.value })}><option>Caixa operacional</option><option>Caixa</option></select></div>
              {!isCard && <div><Label>Situação</Label><select className={selectClass} value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}><option value="pago">Pago</option><option value="pendente">Pendente</option></select></div>}
              {methodSelect(form.paymentMethod, (v) => setForm({ ...form, paymentMethod: v }), methods)}
              <CardFields form={form} cards={cards} set={(patch) => setForm({ ...form, ...patch })} />
              {field("notes", "Observação")}
              <div className="flex justify-end sm:col-span-2"><Button type="button" disabled={saving || !form.costType} title={form.costType ? undefined : "Escolha o tipo de custo"} onClick={async () => { if (await run(() => apiPost("/api/finance/one-off", form), isCard ? (Number(form.installments) > 1 ? `Compra lançada em ${Number(form.installments)} parcelas` : "Compra no cartão registrada (entra no caixa quando a fatura for paga)") : "Saída registrada")) setForm(null); }}>Salvar</Button></div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Linha de entrada: editar (manual ou importada) e excluir (só manual). Asaas é sincronizado: muda no Asaas. */
export interface EntryRow { id: number | null; date: string; client: string | null; amount: number; model: string | null; method?: string | null; notes?: string | null; manual?: boolean; asaas?: boolean; source?: string | null }
export function EntryRowActions({ entry }: { entry: EntryRow }) {
  const { saving, run } = useSaver();
  const [form, setForm] = useState<{ date: string; amount: string; clientName: string; contractModel: string; paymentMethod: string; notes: string } | null>(null);
  if (entry.asaas || !entry.id) return <span className="text-xs text-slate-400" title="Cobrança do Asaas: é sincronizada. Para mudar, altere no Asaas.">Asaas</span>;
  const id = entry.id;
  const remove = async () => {
    if (!window.confirm(`Excluir a entrada de ${brl(entry.amount)} (${entry.client || "sem cliente"})?`)) return;
    await run(() => apiDelete(`/api/finance/entries/${id}`), "Entrada excluída");
  };
  return (
    <span className="inline-flex items-center">
      <Button type="button" variant="ghost" size="icon" className="h-7 w-7" aria-label={`Editar entrada ${entry.client || ""}`} onClick={() => setForm({ date: entry.date.slice(0, 10), amount: String(entry.amount), clientName: entry.client || "", contractModel: entry.model || "", paymentMethod: entry.method || "", notes: entry.notes || "" })}><Pencil className="h-3.5 w-3.5" /></Button>
      {entry.manual
        ? <Button type="button" variant="ghost" size="icon" className="h-7 w-7" aria-label={`Excluir entrada ${entry.client || ""}`} onClick={remove}><Trash2 className="h-3.5 w-3.5 text-red-600" /></Button>
        : <span title="Importada do financeiro antigo: pode editar, mas não excluir." className="inline-flex h-7 w-7 items-center justify-center"><Trash2 className="h-3.5 w-3.5 text-slate-300" /></span>}
      <Dialog open={form !== null} onOpenChange={(open) => !open && setForm(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader><DialogTitle>Editar entrada</DialogTitle><DialogDescription>{entry.manual ? "Entrada lançada à mão." : "Entrada importada do financeiro antigo."}</DialogDescription></DialogHeader>
          {form && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div><Label htmlFor="ee-date">Data</Label><Input id="ee-date" type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></div>
              <div><Label htmlFor="ee-amount">Valor (R$)</Label><Input id="ee-amount" type="number" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></div>
              <div className="sm:col-span-2"><Label htmlFor="ee-client">Cliente</Label><Input id="ee-client" value={form.clientName} onChange={(e) => setForm({ ...form, clientName: e.target.value })} /></div>
              <div><Label>Formato</Label><select className={selectClass} value={form.contractModel} onChange={(e) => setForm({ ...form, contractModel: e.target.value })}><option value="">—</option><option>MRR</option><option>TCV</option></select></div>
              {methodSelect(form.paymentMethod, (v) => setForm({ ...form, paymentMethod: v }), ENTRY_METHODS)}
              <div className="sm:col-span-2"><Label htmlFor="ee-notes">Observação</Label><Input id="ee-notes" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
              <div className="flex justify-end sm:col-span-2"><Button type="button" disabled={saving} onClick={async () => { if (await run(() => apiPut(`/api/finance/entries/${id}`, { ...form, amount: Number(form.amount) }), "Entrada atualizada")) setForm(null); }}>Salvar</Button></div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </span>
  );
}

/** Exclui um gasto avulso; se for parcelado, pergunta se exclui todas as parcelas. Importado do financeiro antigo não exclui. */
export async function deleteOneOffFlow(row: { id: number; description: string | null; installmentTotal?: number | null; legacy?: boolean }, run: (action: () => Promise<unknown>, ok: string) => Promise<boolean>) {
  if (row.legacy) { window.alert("Lançamento importado do financeiro antigo: pode editar, mas não excluir."); return false; }
  if (row.installmentTotal && row.installmentTotal > 1) {
    if (window.confirm(`"${row.description}" é parcelado em ${row.installmentTotal}x.\n\nOK = excluir TODAS as ${row.installmentTotal} parcelas\nCancelar = escolher outra opção`)) {
      return run(() => apiDelete(`/api/finance/one-off/${row.id}?all=1`), `Excluídas as ${row.installmentTotal} parcelas`);
    }
    if (!window.confirm(`Excluir só esta parcela de "${row.description}"?`)) return false;
    return run(() => apiDelete(`/api/finance/one-off/${row.id}`), "Parcela excluída");
  }
  if (!window.confirm(`Excluir "${row.description || "gasto"}"?`)) return false;
  return run(() => apiDelete(`/api/finance/one-off/${row.id}`), "Gasto excluído");
}

/** Linha de saída avulsa: editar e excluir (custo fixo se edita em Pagamentos; importado não exclui). */
export interface ExpenseRowLite { id: number; source: string; description: string | null; category: string | null; dueDate: string | null; purchaseDate?: string | null; cardId?: number | null; value: number; status: string; paymentMethod?: string | null; costType?: string; installmentTotal?: number | null; legacy?: boolean }
export function ExpenseRowActions({ row }: { row: ExpenseRowLite }) {
  const { saving, run } = useSaver();
  const { methods } = usePaymentMethods();
  const [form, setForm] = useState<{ description: string; date: string; value: string; category: string; status: string; paymentMethod: string; costType: string } | null>(null);
  if (row.source !== "avulsa") return <span className="text-xs text-slate-400" title="Lançamento de custo fixo: edite em Financeiro › Pagamentos.">fixo</span>;
  return (
    <span className="inline-flex items-center">
      <Button type="button" variant="ghost" size="icon" className="h-7 w-7" aria-label={`Editar ${row.description || "saída"}`} onClick={() => setForm({ description: row.description || "", date: ((row.cardId ? row.purchaseDate : null) || row.dueDate || "").slice(0, 10), value: String(row.value), category: row.category || "", status: row.status, paymentMethod: row.paymentMethod || "", costType: row.costType || "variavel" })}><Pencil className="h-3.5 w-3.5" /></Button>
      {row.legacy
        ? <span title="Importado do financeiro antigo: pode editar, mas não excluir." className="inline-flex h-7 w-7 items-center justify-center"><Trash2 className="h-3.5 w-3.5 text-slate-300" /></span>
        : <Button type="button" variant="ghost" size="icon" className="h-7 w-7" aria-label={`Excluir ${row.description || "saída"}`} onClick={() => deleteOneOffFlow(row, run)}><Trash2 className="h-3.5 w-3.5 text-red-600" /></Button>}
      <Dialog open={form !== null} onOpenChange={(open) => !open && setForm(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader><DialogTitle>Editar saída</DialogTitle><DialogDescription>{row.installmentTotal ? "Compra parcelada: muda só esta parcela." : "Gasto avulso."}</DialogDescription></DialogHeader>
          {form && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2"><Label htmlFor="xe-desc">Descrição</Label><Input id="xe-desc" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
              {costTypeSelect(form.costType, (v) => setForm({ ...form, costType: v }))}
              <div><Label htmlFor="xe-date">{row.cardId ? "Data da compra" : "Data"}</Label><Input id="xe-date" type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></div>
              <div><Label htmlFor="xe-value">Valor (R$)</Label><Input id="xe-value" type="number" step="0.01" value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} /></div>
              <div><Label htmlFor="xe-cat">Categoria</Label><Input id="xe-cat" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} /></div>
              {methodSelect(form.paymentMethod, (v) => setForm({ ...form, paymentMethod: v }), methods)}
              {!row.cardId && <div><Label>Situação</Label><select className={selectClass} value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}><option value="pago">Pago</option><option value="pendente">Pendente</option></select></div>}
              <div className="flex justify-end sm:col-span-2"><Button type="button" disabled={saving || !form.costType} onClick={async () => { if (await run(() => apiPut(`/api/finance/one-off/${row.id}`, form), "Saída atualizada")) setForm(null); }}>Salvar</Button></div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </span>
  );
}
