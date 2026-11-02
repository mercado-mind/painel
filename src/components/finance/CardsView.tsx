import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CreditCard, Loader2, Pencil, Plus } from "lucide-react";
import { HelpButton } from "@/components/HelpDialog";
import { HELP } from "@/lib/sectionHelp";
import { apiGet, apiPost, apiPut } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { useSaver } from "./PaymentsCostsViews";

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const date = (d: string | null) => (d ? d.slice(0, 10).split("-").reverse().join("/") : "—");

interface Item { id: number; purchaseDate: string | null; description: string | null; category: string | null; value: number; status: string; installment: string | null; fixed: boolean }
interface Invoice { dueDate: string; total: number; count: number; paid: boolean }
interface CardRow {
  id: number; name: string; method: string; creditLimit: number; closingDay: number; dueDay: number; active: boolean;
  used: number; available: number; usedPct: number | null; overdue: number; futureInstallments: number; spentInMonth: number;
  currentInvoice: Invoice; nextInvoice: Invoice; currentItems: Item[]; nextItems: Item[];
}
type Resp = { month: string; today: string; cards: CardRow[] };
type Form = { id?: number; name: string; creditLimit: string; closingDay: string; dueDay: string; active: boolean };

function InvoiceBlock({ title, invoice, items, help, onPay }: { title: string; invoice: Invoice; items: Item[]; help: string; onPay?: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-md border border-slate-200 p-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="flex items-center gap-1 text-xs font-medium uppercase tracking-wide text-slate-500">{title}<HelpButton title={title} help={HELP[help]} className="-my-1" /></p>
          <p className="whitespace-nowrap text-lg font-bold text-slate-900">{brl(invoice.total)}</p>
          <p className="text-xs text-slate-500">Vence {date(invoice.dueDate)} · {invoice.count} lançamento(s){invoice.paid ? " · paga" : ""}</p>
        </div>
        {onPay && invoice.count > 0 && !invoice.paid && <Button type="button" size="sm" variant="outline" onClick={onPay}>Dar baixa</Button>}
      </div>
      {items.length > 0 && <button type="button" className="mt-2 text-xs text-blue-700 hover:underline" onClick={() => setOpen(!open)}>{open ? "Esconder itens" : "Ver itens"}</button>}
      {open && (
        <ul className="mt-2 divide-y divide-slate-100 text-xs">
          {items.map((i) => (
            <li key={i.id} className="flex justify-between gap-2 py-1.5">
              <span className="min-w-0">{date(i.purchaseDate)} · {i.description}{i.installment ? ` (${i.installment})` : ""} <span className="text-slate-400">{i.category}{i.fixed ? " · fixo" : ""}</span></span>
              <span className={cn("whitespace-nowrap", i.status === "pago" && "text-slate-400")}>{brl(i.value)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Financeiro › Cartões: limite, usado, disponível, fatura atual e próxima, com "dar baixa" na fatura. */
export function CardsView({ month }: { month: string }) {
  const query = useQuery<Resp>({ queryKey: ["finance", "cards", month], queryFn: () => apiGet("/api/finance/cards", { month }) as Promise<Resp> });
  const { saving, run } = useSaver();
  const [form, setForm] = useState<Form | null>(null);
  const [paying, setPaying] = useState<{ card: CardRow; invoice: Invoice; paidAt: string } | null>(null);
  if (query.isLoading) return <div className="flex min-h-[200px] items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-blue-600" /></div>;
  if (!query.data) return <p className="text-sm text-red-600">{(query.error as Error)?.message || "Erro ao carregar os cartões."}</p>;
  const { cards, today } = query.data;
  const save = async () => {
    if (!form) return;
    const body = { name: form.name, creditLimit: Number(form.creditLimit), closingDay: Number(form.closingDay), dueDay: Number(form.dueDay), active: form.active };
    if (await run(() => (form.id ? apiPut(`/api/finance/cards/${form.id}`, body) : apiPost("/api/finance/cards", body)), "Cartão salvo")) setForm(null);
  };
  const field = (key: "name" | "creditLimit" | "closingDay" | "dueDay", label: string, type = "text") => form && (
    <div><Label htmlFor={`card-${key}`}>{label}</Label><Input id={`card-${key}`} type={type} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} /></div>
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-500">Compra no cartão não sai do caixa na hora: entra no caixa e na DRE na data em que a fatura é paga.</p>
        <Button type="button" size="sm" variant="outline" onClick={() => setForm({ name: "", creditLimit: "", closingDay: "", dueDay: "", active: true })}><Plus className="mr-1 h-4 w-4" />Novo cartão</Button>
      </div>
      {cards.length === 0 && <p className="text-sm text-slate-400">Nenhum cartão cadastrado.</p>}
      <div className="grid gap-5 xl:grid-cols-2">
        {cards.map((c) => {
          const pct = Math.min(100, Math.max(0, c.usedPct ?? 0));
          return (
            <Card key={c.id} className={cn("min-w-0 border-slate-200 shadow-sm", !c.active && "opacity-60")}>
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0 pb-2">
                <CardTitle className="flex items-center gap-2 text-base"><CreditCard className="h-4 w-4 text-slate-500" />{c.method}<HelpButton title="Cartão" help={HELP["fin.cards.card"]} />{!c.active && <Badge variant="secondary">Inativo</Badge>}</CardTitle>
                <div className="flex items-center gap-2 text-xs text-slate-500">Fecha dia {c.closingDay} · vence dia {c.dueDay}
                  <Button type="button" variant="ghost" size="icon" aria-label={`Editar ${c.method}`} onClick={() => setForm({ id: c.id, name: c.name, creditLimit: String(c.creditLimit), closingDay: String(c.closingDay), dueDay: String(c.dueDay), active: c.active })}><Pencil className="h-4 w-4" /></Button>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div>
                  <div className="flex flex-wrap justify-between gap-2 text-sm">
                    <span>Usado <b>{brl(c.used)}</b> de {brl(c.creditLimit)}</span>
                    <span className={cn("font-semibold", c.available < 0 ? "text-red-600" : "text-emerald-700")}>Disponível {brl(c.available)}</span>
                  </div>
                  <div className="mt-1 h-2.5 w-full overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-label={`Limite usado do ${c.method}`} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
                    <div className={cn("h-full rounded-full", pct >= 90 ? "bg-red-500" : pct >= 70 ? "bg-amber-500" : "bg-blue-600")} style={{ width: `${pct}%` }} />
                  </div>
                  <p className="mt-1 flex items-center gap-1 text-xs text-slate-500">{c.usedPct ?? 0}% do limite · parcelas futuras {brl(c.futureInstallments)}{c.overdue > 0 && <span className="text-red-600"> · vencido {brl(c.overdue)}</span>}<HelpButton title="Limite usado" help={HELP["fin.cards.limit"]} className="-my-1" /></p>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <InvoiceBlock title="Fatura atual" invoice={c.currentInvoice} items={c.currentItems} help="fin.cards.current" onPay={() => setPaying({ card: c, invoice: c.currentInvoice, paidAt: c.currentInvoice.dueDate <= today ? c.currentInvoice.dueDate : today })} />
                  <InvoiceBlock title="Próxima fatura" invoice={c.nextInvoice} items={c.nextItems} help="fin.cards.next" />
                </div>
                <p className="flex items-center gap-1 text-xs text-slate-500">Gasto no mês (pela data da compra): <b className="text-slate-800">{brl(c.spentInMonth)}</b><HelpButton title="Gasto no mês (cartão)" help={HELP["fin.cards.spend"]} className="-my-1" /></p>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <Dialog open={form !== null} onOpenChange={(open) => !open && setForm(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader><DialogTitle>{form?.id ? "Editar cartão" : "Novo cartão"}</DialogTitle><DialogDescription>O ciclo define em que fatura cada compra cai e quando ela entra no caixa.</DialogDescription></DialogHeader>
          {form && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">{field("name", "Nome (ex.: C6, Asaas)")}</div>
              <div className="sm:col-span-2">{field("creditLimit", "Limite (R$)", "number")}</div>
              {field("closingDay", "Dia de fechamento", "number")}
              {field("dueDay", "Dia de vencimento", "number")}
              <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} />Ativo (aparece nas formas de pagamento)</label>
              <div className="flex justify-end sm:col-span-2"><Button type="button" disabled={saving} onClick={save}>Salvar</Button></div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={paying !== null} onOpenChange={(open) => !open && setPaying(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader><DialogTitle>Dar baixa · fatura {paying?.card.method}</DialogTitle><DialogDescription>Marca como pagas as {paying?.invoice.count} compras/parcelas que vencem em {date(paying?.invoice.dueDate || null)} ({brl(paying?.invoice.total || 0)}). Elas entram no caixa e na DRE na data do pagamento.</DialogDescription></DialogHeader>
          {paying && (
            <div className="space-y-3">
              <div><Label htmlFor="inv-paid">Data do pagamento</Label><Input id="inv-paid" type="date" value={paying.paidAt} onChange={(e) => setPaying({ ...paying, paidAt: e.target.value })} /></div>
              <div className="flex justify-end"><Button type="button" disabled={saving} onClick={async () => { if (await run(() => apiPost(`/api/finance/cards/${paying.card.id}/pay-invoice`, { dueDate: paying.invoice.dueDate, paidAt: paying.paidAt }), `Fatura ${paying.card.method} paga: ${brl(paying.invoice.total)}`)) setPaying(null); }}>Confirmar</Button></div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
