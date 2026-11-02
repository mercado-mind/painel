import { useState } from "react";
import { HelpButton } from "@/components/HelpDialog";
import { HELP } from "@/lib/sectionHelp";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { apiDelete, apiGet, apiPost, apiPut } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { cardPaymentDate, installmentDates, type CardCycle } from "@/lib/cardCycle";
import { deleteOneOffFlow } from "./FinanceManual";

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const date = (d: string | null) => (d ? d.slice(0, 10).split("-").reverse().join("/") : "—");
const CLASS: Record<string, string> = { operacao: "Operação", crescimento: "Crescimento", protecao: "Proteção" };
export const selectClass = "flex h-9 w-full rounded-md border border-input bg-background px-2 text-sm";
const value = (r: { actualValue: number | null; plannedValue: number | null }) => Number(r.actualValue ?? r.plannedValue ?? 0);

interface ExpenseRow {
  id: number; source: string; description: string | null; category: string | null; costClass: string; fundingSource: string | null;
  dueDate: string | null; paidAt: string | null; plannedValue: number | null; actualValue: number | null; status: string; paymentMethod: string | null; notes: string | null;
  costType?: string; purchaseDate?: string | null; cardId?: number | null; paymentDateManual?: boolean; installmentNumber?: number | null; installmentTotal?: number | null; legacy?: boolean;
}
interface FixedRow {
  id: number; description: string; category: string | null; costClass: string; monthlyValue: number; paymentMethod: string | null; dueDay: number | null;
  startMonth: string | null; endMonth: string | null; status: string; fundingSource: string; notes: string | null; costType?: string;
}

export function Card3({ items }: { items: Array<[string, string, string, string?]> }) {
  return (
    <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(180px,1fr))]">
      {items.map(([label, v, hint, help]) => (
        <Card key={label} className="min-w-0 border-slate-200 shadow-sm">
          <CardContent className="p-4">
            <div className="flex items-start justify-between gap-1"><p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p><HelpButton title={label} help={help ? HELP[help] : undefined} className="-mr-2 -mt-1" /></div>
            <p className="mt-1 whitespace-nowrap font-bold leading-tight text-slate-900 [font-size:clamp(1.05rem,1.6vw,1.5rem)]">{v}</p>
            <p className="mt-1 text-xs text-slate-500">{hint}</p>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

/** Formas padrão (antes de carregar os cartões cadastrados). */
export const PAYMENT_METHODS = ["Pix", "Cartão C6", "Cartão Asaas"];
export const ENTRY_METHODS = ["Pix", "Cartão", "Boleto"];

/** Formas de pagamento + ciclo de cada cartão (vem de Financeiro › Cartões). */
export function usePaymentMethods() {
  const query = useQuery<{ methods: string[]; cards: CardCycle[] }>({
    queryKey: ["finance", "payment-methods"],
    queryFn: () => apiGet("/api/finance/payment-methods") as Promise<{ methods: string[]; cards: CardCycle[] }>,
    staleTime: 5 * 60_000,
  });
  return { methods: query.data?.methods || PAYMENT_METHODS, cards: query.data?.cards || [] };
}

/** Campos extras quando a forma é cartão: parcelas e data de pagamento (fatura), com ajuste manual. */
export type CardFormFields = { installments: string; paymentDate: string; paymentDateManual: boolean };
export function CardFields({ form, set, cards, editing }: { form: { date: string; paymentMethod: string; value: string } & CardFormFields; set: (patch: Partial<CardFormFields>) => void; cards: CardCycle[]; editing?: boolean }) {
  const card = cards.find((c) => c.method === form.paymentMethod);
  if (!card) return null;
  const auto = /^\d{4}-\d{2}-\d{2}$/.test(form.date) ? cardPaymentDate(form.date, card) : "";
  const first = form.paymentDateManual && form.paymentDate ? form.paymentDate : auto;
  const n = Math.max(1, Math.min(48, Number(form.installments) || 1));
  const dates = first ? installmentDates(first, editing ? 1 : n, card.dueDay) : [];
  const each = Number(form.value) > 0 ? Number(form.value) / n : 0;
  return (
    <div className="space-y-2 rounded-md border border-blue-100 bg-blue-50/50 p-3 text-sm sm:col-span-2">
      <p className="text-xs text-slate-600">Cartão {card.name}: fecha dia {card.closingDay}, vence dia {card.dueDay}. A data acima é a da <b>compra</b>; no caixa e na DRE conta a data de <b>pagamento da fatura</b>.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {!editing && <div><Label htmlFor="card-inst">Parcelas</Label><Input id="card-inst" type="number" min={1} max={48} value={form.installments} onChange={(e) => set({ installments: e.target.value })} /></div>}
        <div>
          <Label htmlFor="card-pay">Pagamento{n > 1 && !editing ? " da 1ª parcela" : ""}</Label>
          {form.paymentDateManual
            ? <Input id="card-pay" type="date" value={form.paymentDate || auto} onChange={(e) => set({ paymentDate: e.target.value })} />
            : <p className="flex h-9 items-center font-medium text-slate-900">{date(auto)} <span className="ml-1 text-xs font-normal text-slate-500">(fatura)</span></p>}
          <label className="mt-1 flex items-center gap-1 text-xs text-slate-600"><input type="checkbox" checked={form.paymentDateManual} onChange={(e) => set({ paymentDateManual: e.target.checked, paymentDate: e.target.checked ? (form.paymentDate || auto) : "" })} />Alterar à mão</label>
        </div>
      </div>
      {n > 1 && !editing && <p className="text-xs text-slate-600">{n}× de {brl(each)}: {dates.map(date).join(", ")}</p>}
    </div>
  );
}
const norm = (t: unknown) => String(t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
/** Busca por nome (sem acento, sem maiúscula). */
export const matches = (q: string, ...fields: unknown[]) => !q.trim() || fields.some((f) => norm(f).includes(norm(q.trim())));
export function SearchBox({ value, onChange, placeholder = "Buscar por nome" }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <div className="relative w-full sm:w-64">
      <Search className="pointer-events-none absolute left-2 top-2.5 h-4 w-4 text-slate-400" />
      <Input aria-label={placeholder} className="h-9 pl-8" placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}
export const COST_TYPE: Record<string, string> = { fixo: "Fixo", variavel: "Variável" };
/** Tipo de custo (obrigatório): Fixo ou Variável. */
export const costTypeSelect = (v: string, onChange: (v: string) => void) => (
  <div><Label>Tipo de custo *</Label><select aria-label="Tipo de custo" className={cn(selectClass, !v && "border-amber-400")} value={v} onChange={(e) => onChange(e.target.value)}><option value="">Escolha…</option><option value="fixo">Fixo</option><option value="variavel">Variável</option></select></div>
);
export const costTypeBadge = (v?: string) => (v ? <Badge variant="outline" className={cn("font-normal", v === "variavel" ? "border-amber-300 text-amber-800" : "border-slate-300 text-slate-700")}>{COST_TYPE[v] || v}</Badge> : null);

export const methodSelect = (v: string, onChange: (v: string) => void, methods: string[] = PAYMENT_METHODS) => (
  <div><Label>Forma de pagamento</Label><select className={selectClass} value={methods.includes(v) ? v : ""} onChange={(e) => onChange(e.target.value)}><option value="">—</option>{methods.map((m) => <option key={m}>{m}</option>)}</select></div>
);

export function useSaver() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [saving, setSaving] = useState(false);
  const run = async (action: () => Promise<unknown>, ok: string) => {
    try {
      setSaving(true);
      await action();
      toast({ title: ok });
      await queryClient.invalidateQueries({ queryKey: ["finance"] });
      return true;
    } catch (error: unknown) {
      toast({ title: "Não foi possível salvar", description: error instanceof Error ? error.message : "", variant: "destructive" });
      return false;
    } finally {
      setSaving(false);
    }
  };
  return { saving, run };
}

/** Financeiro › Pagamentos: previsto, pago e em aberto do mês, com "dar baixa". */
export function PaymentsView({ month }: { month: string }) {
  type Resp = { summary: { count: number; planned: number; paid: number; open: number }; rows: ExpenseRow[]; attention?: { overdue: ExpenseRow[]; dueSoon: ExpenseRow[] } };
  const query = useQuery<Resp>({
    queryKey: ["finance", "payments", month],
    queryFn: () => apiGet("/api/finance/payments", { month }) as Promise<Resp>,
  });
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<{ id: number; name: string; value: string; dueDate: string; paid: boolean; paidAt: string; paymentMethod: string } | null>(null);
  const { methods } = usePaymentMethods();
  const { saving, run } = useSaver();
  const [paying, setPaying] = useState<{ id: number; name: string; paidAt: string; value: string } | null>(null);
  if (query.isLoading) return <div className="flex min-h-[200px] items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-blue-600" /></div>;
  if (!query.data) return <p className="text-sm text-red-600">{(query.error as Error)?.message || "Erro ao carregar os pagamentos."}</p>;
  const { summary } = query.data;
  const rows = query.data.rows.filter((r) => matches(q, r.description, r.category));
  const attention = [...(query.data.attention?.overdue || []), ...(query.data.attention?.dueSoon || [])];
  const today = new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);
  return (
    <div className="space-y-5">
      <Card3 items={[
        ["Previsto", brl(summary.planned), `${summary.count} lançamento(s)`, "fin.pay.planned"],
        ["Pago", brl(summary.paid), "Baixado no período", "fin.pay.paid"],
        ["Em aberto", brl(summary.open), "Pendente ou vencido", "fin.pay.open"],
      ]} />
      {attention.length > 0 && (
        <Card className="min-w-0 border-amber-200 bg-amber-50/40 shadow-sm">
          <CardHeader className="pb-2"><CardTitle className="flex items-center gap-1 text-base">Atenção: vencidos e vencendo nos próximos 7 dias<HelpButton title="Atenção" help={HELP["fin.pay.attention"]} /></CardTitle></CardHeader>
          <CardContent>
            <ul className="divide-y divide-amber-100 text-sm">
              {attention.map((r) => <li key={r.id} className="flex justify-between gap-2 py-2"><span className="min-w-0 truncate">{r.description}</span><span className={cn("whitespace-nowrap", (r.dueDate || "") < today ? "text-red-600" : "text-slate-600")}>{date(r.dueDate)} · {brl(value(r))}</span></li>)}
            </ul>
          </CardContent>
        </Card>
      )}
      <Card className="min-w-0 border-slate-200 shadow-sm">
        <CardHeader className="pb-2"><SearchBox value={q} onChange={setQ} /></CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-left text-sm">
            <thead className="border-b text-xs uppercase tracking-wide text-slate-400">
              <tr><th className="pb-3 pr-3">Vencimento</th><th className="pb-3 pr-3">Descrição</th><th className="pb-3 pr-3">Categoria</th><th className="pb-3 pr-3">Fonte</th><th className="pb-3 pr-3">Origem</th><th className="pb-3 pr-3 text-right">Valor</th><th className="pb-3 pr-3">Situação</th><th className="pb-3" /></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => {
                const overdue = r.status !== "pago" && (r.dueDate || "") < today;
                return (
                  <tr key={r.id}>
                    <td className="py-2 pr-3">{date(r.dueDate)}</td>
                    <td className="py-2 pr-3 font-medium text-slate-900">{r.description}{r.cardId ? <span className="block text-xs font-normal text-slate-500">{r.paymentMethod}{r.purchaseDate ? ` · compra ${date(r.purchaseDate)}` : ""}</span> : null}</td>
                    <td className="py-2 pr-3">{r.category} <span className="text-xs text-slate-500">{CLASS[r.costClass]}</span></td>
                    <td className="py-2 pr-3">{r.fundingSource || "Caixa operacional"}</td>
                    <td className="py-2 pr-3">{r.source === "custo_fixo" ? "Custo fixo" : "Custo avulso"}</td>
                    <td className="whitespace-nowrap py-2 pr-3 text-right">{brl(value(r))}</td>
                    <td className="py-2 pr-3"><Badge variant={r.status === "pago" ? "outline" : overdue ? "destructive" : "secondary"}>{r.status === "pago" ? `Pago ${date(r.paidAt)}` : overdue ? "Vencido" : "Pendente"}</Badge></td>
                    <td className="whitespace-nowrap py-2 text-right">
                      <Button type="button" variant="ghost" size="icon" aria-label={`Editar ${r.description}`} title={r.status === "pago" ? "Editar valor, data do pagamento e forma" : "Editar valor só deste mês"} onClick={() => setEditing({ id: r.id, name: r.description || "", value: String(value(r)), dueDate: (r.dueDate || "").slice(0, 10), paid: r.status === "pago", paidAt: (r.paidAt || "").slice(0, 10), paymentMethod: r.paymentMethod || "" })}><Pencil className="h-4 w-4" /></Button>
                      {r.status !== "pago" && <Button type="button" size="sm" variant="outline" onClick={() => setPaying({ id: r.id, name: r.description || "", paidAt: today, value: String(value(r)) })}>Dar baixa</Button>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </CardContent>
      </Card>
      <Dialog open={paying !== null} onOpenChange={(open) => !open && setPaying(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader><DialogTitle>Dar baixa · {paying?.name}</DialogTitle><DialogDescription>Marca o lançamento como pago.</DialogDescription></DialogHeader>
          {paying && (
            <div className="space-y-3">
              <div><Label htmlFor="pay-date">Data do pagamento</Label><Input id="pay-date" type="date" value={paying.paidAt} onChange={(e) => setPaying({ ...paying, paidAt: e.target.value })} /></div>
              <div><Label htmlFor="pay-value">Valor pago (R$)</Label><Input id="pay-value" type="number" step="0.01" value={paying.value} onChange={(e) => setPaying({ ...paying, value: e.target.value })} /></div>
              <div className="flex justify-end"><Button type="button" disabled={saving} onClick={async () => { if (await run(() => apiPost(`/api/finance/payments/${paying.id}/pay`, { paidAt: paying.paidAt, value: Number(paying.value) }), "Baixa registrada")) setPaying(null); }}>Confirmar</Button></div>
            </div>
          )}
        </DialogContent>
      </Dialog>
      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader><DialogTitle>Editar · {editing?.name}</DialogTitle><DialogDescription>Muda só este lançamento. O custo fixo continua igual.{editing?.paid ? " Já pago: dá para corrigir valor, data e forma, ou voltar para pendente." : ""}</DialogDescription></DialogHeader>
          {editing && (
            <div className="space-y-3">
              <div><Label htmlFor="ed-value">Valor (R$)</Label><Input id="ed-value" type="number" step="0.01" value={editing.value} onChange={(e) => setEditing({ ...editing, value: e.target.value })} /></div>
              <div><Label htmlFor="ed-due">Vencimento</Label><Input id="ed-due" type="date" value={editing.dueDate} onChange={(e) => setEditing({ ...editing, dueDate: e.target.value })} /></div>
              {editing.paid && <div><Label htmlFor="ed-paid">Data do pagamento</Label><Input id="ed-paid" type="date" value={editing.paidAt} onChange={(e) => setEditing({ ...editing, paidAt: e.target.value })} /></div>}
              {methodSelect(editing.paymentMethod, (v) => setEditing({ ...editing, paymentMethod: v }), methods)}
              <div className="flex flex-wrap justify-between gap-2">
                {editing.paid ? <Button type="button" variant="outline" disabled={saving} onClick={async () => { if (!window.confirm(`Voltar "${editing.name}" para pendente? Ele sai do caixa do mês.`)) return; if (await run(() => apiPost(`/api/finance/payments/${editing.id}/unpay`), "Voltou para pendente")) setEditing(null); }}>Voltar para pendente</Button> : <span />}
                <Button type="button" disabled={saving} onClick={async () => { if (await run(() => apiPut(`/api/finance/payments/${editing.id}`, { value: Number(editing.value), dueDate: editing.dueDate, ...(editing.paid ? { paidAt: editing.paidAt } : {}), ...(editing.paymentMethod ? { paymentMethod: editing.paymentMethod } : {}) }), "Lançamento atualizado")) setEditing(null); }}>Salvar</Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

type FixedForm = { id?: number; costType: string; description: string; category: string; costClass: string; monthlyValue: string; paymentMethod: string; dueDay: string; startMonth: string; endMonth: string; status: string; fundingSource: string; notes: string };
type OneOffForm = { id?: number; costType: string; date: string; description: string; category: string; costClass: string; value: string; status: string; paymentMethod: string; fundingSource: string; notes: string } & CardFormFields;

/** Financeiro › Custos: custos fixos (todos) e avulsos do mês, com cadastro e edição. */
export function CostsView({ month }: { month: string }) {
  const query = useQuery<{ summary: { operational: number; cashOutflow: number; cashPending: number; activeFixed: number; totalFixed: number }; fixed: FixedRow[]; oneOff: ExpenseRow[] }>({
    queryKey: ["finance", "costs", month],
    queryFn: () => apiGet("/api/finance/costs", { month }) as Promise<{ summary: { operational: number; cashOutflow: number; cashPending: number; activeFixed: number; totalFixed: number }; fixed: FixedRow[]; oneOff: ExpenseRow[] }>,
  });
  const { saving, run } = useSaver();
  const { toast } = useToast();
  const { methods, cards } = usePaymentMethods();
  const isCard = (m: string) => cards.some((c) => c.method === m);
  const [fixedForm, setFixedForm] = useState<FixedForm | null>(null);
  const [oneOffForm, setOneOffForm] = useState<OneOffForm | null>(null);
  const [q, setQ] = useState("");
  const [typeFilter, setTypeFilter] = useState<"" | "fixo" | "variavel">("");
  if (query.isLoading) return <div className="flex min-h-[200px] items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-blue-600" /></div>;
  if (!query.data) return <p className="text-sm text-red-600">{(query.error as Error)?.message || "Erro ao carregar os custos."}</p>;
  const byType = (t?: string) => !typeFilter || (t || "") === typeFilter;
  const { summary } = query.data;
  const fixed = query.data.fixed.filter((c) => matches(q, c.description, c.category) && byType(c.costType));
  const oneOff = query.data.oneOff.filter((e) => matches(q, e.description, e.category) && byType(e.costType));
  const remove = async (url: string, name: string, warn: string) => {
    if (!window.confirm(`Excluir "${name}"? ${warn}`)) return;
    await run(() => apiDelete(url), "Excluído");
  };

  const saveFixed = async () => {
    if (!fixedForm) return;
    if (!fixedForm.costType) { toast({ title: "Escolha o tipo de custo", description: "Fixo ou Variável é obrigatório.", variant: "destructive" }); return; }
    const body = { ...fixedForm, month };
    if (await run(() => (fixedForm.id ? apiPut(`/api/finance/fixed-costs/${fixedForm.id}`, body) : apiPost("/api/finance/fixed-costs", body)), "Custo salvo")) setFixedForm(null);
  };
  const saveOneOff = async () => {
    if (!oneOffForm) return;
    if (!oneOffForm.costType) { toast({ title: "Escolha o tipo de custo", description: "Fixo ou Variável é obrigatório.", variant: "destructive" }); return; }
    const card = isCard(oneOffForm.paymentMethod);
    const ok = card && !oneOffForm.id && Number(oneOffForm.installments) > 1 ? `Compra lançada em ${Number(oneOffForm.installments)} parcelas` : card ? "Compra no cartão salva (entra no caixa quando a fatura for paga)" : "Gasto salvo";
    if (await run(() => (oneOffForm.id ? apiPut(`/api/finance/one-off/${oneOffForm.id}`, oneOffForm) : apiPost("/api/finance/one-off", oneOffForm)), ok)) setOneOffForm(null);
  };
  const fField = (key: keyof FixedForm & string, label: string, type = "text") => fixedForm && (
    <div><Label htmlFor={`f-${key}`}>{label}</Label><Input id={`f-${key}`} type={type} value={String(fixedForm[key] ?? "")} onChange={(e) => setFixedForm({ ...fixedForm, [key]: e.target.value })} /></div>
  );
  const oField = (key: keyof OneOffForm & string, label: string, type = "text") => oneOffForm && (
    <div><Label htmlFor={`o-${key}`}>{label}</Label><Input id={`o-${key}`} type={type} value={String(oneOffForm[key] ?? "")} onChange={(e) => setOneOffForm({ ...oneOffForm, [key]: e.target.value })} /></div>
  );
  const classSelect = (v: string, onChange: (v: string) => void) => (
    <div><Label>Tipo</Label><select className={selectClass} value={v} onChange={(e) => onChange(e.target.value)}><option value="operacao">Operação</option><option value="crescimento">Crescimento</option><option value="protecao">Proteção</option></select></div>
  );
  const sourceSelect = (v: string, onChange: (v: string) => void) => (
    <div><Label>Fonte do dinheiro</Label><select className={selectClass} value={v} onChange={(e) => onChange(e.target.value)}><option>Caixa operacional</option><option>Caixa</option></select></div>
  );

  return (
    <div className="space-y-5">
      <Card3 items={[
        ["Custos operacionais", brl(summary.operational), "Caixa operacional", "fin.costs.operational"],
        ["Saída do caixa", brl(summary.cashOutflow), "Variável: fonte Caixa, pago no mês", "fin.costs.cash"],
        ["Cadastros ativos", String(summary.activeFixed), `Custos fixos vigentes no mês (de ${summary.totalFixed})`, "fin.costs.active"],
      ]} />
      <div className="flex flex-wrap items-center gap-2">
        <SearchBox value={q} onChange={setQ} />
        <select aria-label="Filtrar por tipo de custo" className={cn(selectClass, "w-auto")} value={typeFilter} onChange={(e) => setTypeFilter(e.target.value as "" | "fixo" | "variavel")}><option value="">Fixo e variável</option><option value="fixo">Só fixos</option><option value="variavel">Só variáveis</option></select>
        <HelpButton title="Tipo de custo" help={HELP["fin.costs.type"]} />
      </div>
      <p className="text-xs text-slate-500">Custos fixos geram cobranças mensais em Pagamentos; custos avulsos são contabilizados uma única vez.</p>

      <Card className="min-w-0 border-slate-200 shadow-sm">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0">
          <CardTitle className="text-base">Custos fixos</CardTitle>
          <Button type="button" size="sm" onClick={() => setFixedForm({ costType: "fixo", description: "", category: "", costClass: "operacao", monthlyValue: "", paymentMethod: "Pix", dueDay: "5", startMonth: month, endMonth: "", status: "Ativo", fundingSource: "Caixa operacional", notes: "" })}><Plus className="mr-1 h-4 w-4" />Novo custo</Button>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full min-w-[860px] text-left text-sm">
            <thead className="border-b text-xs uppercase tracking-wide text-slate-400">
              <tr><th className="pb-3 pr-3">Descrição</th><th className="pb-3 pr-3">Fixo/Variável</th><th className="pb-3 pr-3">Categoria</th><th className="pb-3 pr-3">Tipo</th><th className="pb-3 pr-3">Fonte</th><th className="pb-3 pr-3 text-right">Valor/mês</th><th className="pb-3 pr-3">Dia</th><th className="pb-3 pr-3">Vigência</th><th className="pb-3 pr-3">Situação</th><th className="pb-3" /></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {fixed.map((c) => (
                <tr key={c.id} className={cn(c.status !== "Ativo" && "text-slate-400")}>
                  <td className="py-2 pr-3 font-medium">{c.description}</td>
                  <td className="py-2 pr-3">{costTypeBadge(c.costType)}</td>
                  <td className="py-2 pr-3">{c.category}</td>
                  <td className="py-2 pr-3">{CLASS[c.costClass]}</td>
                  <td className="py-2 pr-3">{c.fundingSource}</td>
                  <td className="whitespace-nowrap py-2 pr-3 text-right">{brl(c.monthlyValue)}</td>
                  <td className="py-2 pr-3">{c.dueDay}</td>
                  <td className="whitespace-nowrap py-2 pr-3">{(c.startMonth || "").slice(0, 7)} → {c.endMonth ? c.endMonth.slice(0, 7) : "sem fim"}</td>
                  <td className="py-2 pr-3">{c.status}</td>
                  <td className="whitespace-nowrap py-2 text-right"><Button type="button" variant="ghost" size="icon" aria-label={`Editar ${c.description}`} onClick={() => setFixedForm({ id: c.id, costType: c.costType || "fixo", description: c.description, category: c.category || "", costClass: c.costClass, monthlyValue: String(c.monthlyValue), paymentMethod: c.paymentMethod || "", dueDay: String(c.dueDay || ""), startMonth: (c.startMonth || "").slice(0, 7), endMonth: (c.endMonth || "").slice(0, 7), status: c.status, fundingSource: c.fundingSource, notes: c.notes || "" })}><Pencil className="h-4 w-4" /></Button><Button type="button" variant="ghost" size="icon" aria-label={`Excluir ${c.description}`} onClick={() => remove(`/api/finance/fixed-costs/${c.id}`, c.description, "Os lançamentos pendentes dele somem; os já pagos continuam.")}><Trash2 className="h-4 w-4 text-red-600" /></Button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>

      <Card className="min-w-0 border-slate-200 shadow-sm">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0">
          <CardTitle className="text-base">Custos avulsos do mês</CardTitle>
          <Button type="button" size="sm" variant="outline" onClick={() => setOneOffForm({ costType: "", date: `${month}-01`, description: "", category: "", costClass: "operacao", value: "", status: "pago", paymentMethod: "Pix", fundingSource: "Caixa", notes: "", installments: "1", paymentDate: "", paymentDateManual: false })}><Plus className="mr-1 h-4 w-4" />Novo gasto avulso</Button>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="border-b text-xs uppercase tracking-wide text-slate-400">
              <tr><th className="pb-3 pr-3">Data</th><th className="pb-3 pr-3">Descrição</th><th className="pb-3 pr-3">Fixo/Variável</th><th className="pb-3 pr-3">Categoria</th><th className="pb-3 pr-3">Fonte</th><th className="pb-3 pr-3 text-right">Valor</th><th className="pb-3 pr-3">Situação</th><th className="pb-3" /></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {oneOff.map((e) => (
                <tr key={e.id}>
                  <td className="py-2 pr-3">{date(e.dueDate)}{e.cardId && e.purchaseDate ? <span className="block text-xs text-slate-500">compra {date(e.purchaseDate)}</span> : null}</td>
                  <td className="py-2 pr-3 font-medium">{e.description}{e.cardId ? <span className="block text-xs font-normal text-slate-500">{e.paymentMethod}</span> : null}</td>
                  <td className="py-2 pr-3">{costTypeBadge(e.costType)}</td>
                  <td className="py-2 pr-3">{e.category} <span className="text-xs text-slate-500">{CLASS[e.costClass]}</span></td>
                  <td className="py-2 pr-3">{e.fundingSource}</td>
                  <td className="whitespace-nowrap py-2 pr-3 text-right">{brl(value(e))}</td>
                  <td className="py-2 pr-3">{e.status}</td>
                  <td className="whitespace-nowrap py-2 text-right"><Button type="button" variant="ghost" size="icon" aria-label={`Editar ${e.description}`} onClick={() => setOneOffForm({ id: e.id, costType: e.costType || "variavel", date: ((e.cardId ? e.purchaseDate : null) || e.dueDate || "").slice(0, 10), description: e.description || "", category: e.category || "", costClass: e.costClass, value: String(value(e)), status: e.status, paymentMethod: e.paymentMethod || "", fundingSource: e.fundingSource || "Caixa operacional", notes: e.notes || "", installments: "1", paymentDate: e.paymentDateManual ? (e.dueDate || "").slice(0, 10) : "", paymentDateManual: Boolean(e.paymentDateManual) })}><Pencil className="h-4 w-4" /></Button>{e.legacy ? <span title="Importado do financeiro antigo: pode editar, mas não excluir." className="inline-flex h-9 w-9 items-center justify-center"><Trash2 className="h-4 w-4 text-slate-300" /></span> : <Button type="button" variant="ghost" size="icon" aria-label={`Excluir ${e.description}`} onClick={() => deleteOneOffFlow(e, run)}><Trash2 className="h-4 w-4 text-red-600" /></Button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>

      <Dialog open={fixedForm !== null} onOpenChange={(open) => !open && setFixedForm(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader><DialogTitle>{fixedForm?.id ? "Editar custo fixo" : "Novo custo fixo"}</DialogTitle><DialogDescription>Gera um lançamento por mês em Pagamentos enquanto estiver ativo.</DialogDescription></DialogHeader>
          {fixedForm && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">{fField("description", "Descrição")}</div>
              {costTypeSelect(fixedForm.costType, (v) => setFixedForm({ ...fixedForm, costType: v }))}
              {fField("category", "Categoria")}
              {classSelect(fixedForm.costClass, (v) => setFixedForm({ ...fixedForm, costClass: v }))}
              {fField("monthlyValue", "Valor mensal (R$)", "number")}
              {fField("dueDay", "Dia de vencimento", "number")}
              {fField("startMonth", "Início", "month")}
              {fField("endMonth", "Fim (opcional)", "month")}
              {methodSelect(fixedForm.paymentMethod, (v) => setFixedForm({ ...fixedForm, paymentMethod: v }), methods)}
              {sourceSelect(fixedForm.fundingSource, (v) => setFixedForm({ ...fixedForm, fundingSource: v }))}
              <div><Label>Situação</Label><select className={selectClass} value={fixedForm.status} onChange={(e) => setFixedForm({ ...fixedForm, status: e.target.value })}><option>Ativo</option><option>Inativo</option></select></div>
              <div className="sm:col-span-2">{fField("notes", "Observação")}</div>
              <div className="flex justify-end sm:col-span-2"><Button type="button" disabled={saving} onClick={saveFixed}>Salvar</Button></div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={oneOffForm !== null} onOpenChange={(open) => !open && setOneOffForm(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader><DialogTitle>{oneOffForm?.id ? "Editar gasto avulso" : "Novo gasto avulso"}</DialogTitle><DialogDescription>Contabilizado uma única vez.</DialogDescription></DialogHeader>
          {oneOffForm && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">{oField("description", "Descrição")}</div>
              {costTypeSelect(oneOffForm.costType, (v) => setOneOffForm({ ...oneOffForm, costType: v }))}
              {oField("date", isCard(oneOffForm.paymentMethod) ? "Data da compra" : "Data", "date")}
              {oField("value", isCard(oneOffForm.paymentMethod) && !oneOffForm.id ? "Valor total (R$)" : "Valor (R$)", "number")}
              {oField("category", "Categoria")}
              {classSelect(oneOffForm.costClass, (v) => setOneOffForm({ ...oneOffForm, costClass: v }))}
              {sourceSelect(oneOffForm.fundingSource, (v) => setOneOffForm({ ...oneOffForm, fundingSource: v }))}
              {!isCard(oneOffForm.paymentMethod) && <div><Label>Situação</Label><select className={selectClass} value={oneOffForm.status} onChange={(e) => setOneOffForm({ ...oneOffForm, status: e.target.value })}><option value="pago">Pago</option><option value="pendente">Pendente</option></select></div>}
              {methodSelect(oneOffForm.paymentMethod, (v) => setOneOffForm({ ...oneOffForm, paymentMethod: v }), methods)}
              <CardFields form={oneOffForm} cards={cards} editing={Boolean(oneOffForm.id)} set={(patch) => setOneOffForm({ ...oneOffForm, ...patch })} />
              {oField("notes", "Observação")}
              <div className="flex justify-end sm:col-span-2"><Button type="button" disabled={saving} onClick={saveOneOff}>Salvar</Button></div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
