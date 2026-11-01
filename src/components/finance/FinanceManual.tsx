import { useState } from "react";
import { ArrowDownCircle, ArrowUpCircle } from "lucide-react";
import { apiPost } from "@/lib/api";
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
