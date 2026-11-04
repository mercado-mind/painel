/**
 * Financeiro da Central — regras puras (sem banco).
 * DRE mensal em dois regimes:
 *  - caixa: receita = entradas no mês (dia em que entrou); despesas = saídas pagas no mês;
 *  - competência: receita = MRR pago no mês + TCV distribuído pelos meses do contrato;
 *    despesas = saídas com competência (mês de referência) no mês, pagas ou não.
 * Imposto = receita bruta × alíquota (fin_config.tax_rate, padrão 6%).
 * Custo operacional = classe "Operação"; despesas = Crescimento + Proteção.
 */
import { Contract, addMonths, isActiveOn, mensaisDoMes, receiptPlan } from "./contractsRules";

export type CostClass = "operacao" | "crescimento" | "protecao";
export type Regime = "caixa" | "competencia";

export interface Entry { entryDate: string; amount: number; contractModel: string | null; clientName: string | null; months?: number | null }
export interface Expense {
    referenceMonth: string | null; dueDate: string | null; paidAt: string | null;
    plannedValue: number | null; actualValue: number | null; status: "pago" | "pendente" | "cancelado";
    costClass: CostClass; category: string | null; description: string | null;
    /** Fonte do dinheiro (como no financeiro antigo): "Caixa operacional" ou "Caixa" (saída do caixa = variável). */
    fundingSource?: string | null;
    /** Variável = fonte "Caixa" (regra do Pedro). */
    variable?: boolean;
}

const round2 = (v: number) => Math.round(v * 100) / 100;
export const monthOf = (day: string | null | undefined) => (day && /^\d{4}-\d{2}/.test(day) ? day.slice(0, 7) : null);

/** Valor da saída: o realizado quando existe, senão o previsto. */
export function expenseValue(e: Expense): number {
    return Number(e.actualValue ?? e.plannedValue ?? 0);
}

/** Mês de caixa da saída paga: data de pagamento válida, senão o vencimento, senão a competência. */
export function expenseCashMonth(e: Expense): string | null {
    const paid = monthOf(e.paidAt);
    if (paid && paid >= "2000-01") return paid;
    return monthOf(e.dueDate) || monthOf(e.referenceMonth);
}

/** TCV vira receita de competência ao longo dos meses do contrato (padrão 3). */
export function competenceSlices(entry: Entry, defaultTcvMonths = 3): Array<{ month: string; amount: number }> {
    const month = monthOf(entry.entryDate);
    if (!month || month < "2000-01") return [];
    if (String(entry.contractModel || "").toUpperCase() !== "TCV") return [{ month, amount: entry.amount }];
    const months = entry.months && entry.months > 1 ? entry.months : defaultTcvMonths;
    const each = round2(entry.amount / months);
    return Array.from({ length: months }, (_, i) => ({
        month: addMonths(`${month}-01`, i).slice(0, 7),
        amount: i === months - 1 ? round2(entry.amount - each * (months - 1)) : each,
    }));
}

export interface DreLine { key: string; label: string; value: number; pct: number | null }

export function buildDre(input: { month: string; regime: Regime; entries: Entry[]; expenses: Expense[]; taxRate: number }) {
    const { month, regime } = input;
    const gross = round2(regime === "caixa"
        ? input.entries.filter((e) => monthOf(e.entryDate) === month).reduce((t, e) => t + e.amount, 0)
        : input.entries.flatMap((e) => competenceSlices(e)).filter((s) => s.month === month).reduce((t, s) => t + s.amount, 0));
    const inMonth = input.expenses.filter((e) => e.status !== "cancelado" && (regime === "caixa"
        ? e.status === "pago" && expenseCashMonth(e) === month
        : monthOf(e.referenceMonth) === month));
    const byClass = (cls: CostClass) => round2(inMonth.filter((e) => e.costClass === cls).reduce((t, e) => t + expenseValue(e), 0));
    const taxes = round2(gross * input.taxRate);
    const net = round2(gross - taxes);
    const operational = byClass("operacao");
    const contribution = round2(net - operational);
    const growth = byClass("crescimento");
    const protection = byClass("protecao");
    const profit = round2(contribution - growth - protection);
    const pct = (v: number) => (gross > 0 ? Math.round((v / gross) * 1000) / 10 : null);
    const lines: DreLine[] = [
        { key: "gross", label: "Receita bruta", value: gross, pct: pct(gross) },
        { key: "taxes", label: `(−) Impostos (${Math.round(input.taxRate * 1000) / 10}%)`, value: -taxes, pct: pct(-taxes) },
        { key: "net", label: "Receita líquida", value: net, pct: pct(net) },
        { key: "operational", label: "(−) Custo operacional (Operação)", value: -operational, pct: pct(-operational) },
        { key: "contribution", label: "Margem de contribuição", value: contribution, pct: pct(contribution) },
        { key: "growth", label: "(−) Despesas de crescimento", value: -growth, pct: pct(-growth) },
        { key: "protection", label: "(−) Despesas de proteção", value: -protection, pct: pct(-protection) },
        { key: "profit", label: "Lucro líquido", value: profit, pct: pct(profit) },
    ];
    const categories = new Map<string, number>();
    for (const e of inMonth) categories.set(`${e.costClass}|${e.category || "Sem categoria"}`, round2((categories.get(`${e.costClass}|${e.category || "Sem categoria"}`) || 0) + expenseValue(e)));
    return {
        month, regime, lines,
        gross, taxes, net, operational, contribution, growth, protection, profit,
        margin: gross > 0 ? Math.round((profit / gross) * 1000) / 10 : null,
        byCategory: [...categories.entries()].map(([key, value]) => ({ costClass: key.split("|")[0], category: key.split("|")[1], value })).sort((a, b) => b.value - a.value),
    };
}

/** Entradas e saídas (caixa) por mês, para o gráfico/tabela. */
export function cashByMonth(entries: Entry[], expenses: Expense[], months: string[]) {
    return months.map((month) => {
        const inflow = round2(entries.filter((e) => monthOf(e.entryDate) === month).reduce((t, e) => t + e.amount, 0));
        const outflow = round2(expenses.filter((e) => e.status === "pago" && expenseCashMonth(e) === month).reduce((t, e) => t + expenseValue(e), 0));
        const pendingOut = round2(expenses.filter((e) => e.status === "pendente" && monthOf(e.referenceMonth) === month).reduce((t, e) => t + expenseValue(e), 0));
        return { month, inflow, outflow, balance: round2(inflow - outflow), pendingOut };
    });
}

/** MRR = mensais ativos no dia; ticket médio = MRR ÷ contratos mensais ativos. */
/** MRR contratado do mês (regra em contractsRules.mensaisDoMes: só quem tem parcela no mês). */
export function mrrKpis(contracts: Contract[], monthOrDay: string) {
    const mensais = mensaisDoMes(contracts, monthOrDay);
    const mrr = round2(mensais.reduce((t, c) => t + (c.monthlyValue || 0), 0));
    return { mrr, activeMensal: mensais.length, ticket: mensais.length ? round2(mrr / mensais.length) : 0 };
}

/**
 * "A receber": parcelas previstas dos contratos MRR ativos a partir de hoje
 * (do plano de cada contrato) + cobranças pendentes/vencidas do Asaas, por mês.
 */
export function receivables(contracts: Contract[], day: string, asaasOpen: Array<{ dueDate: string | null; amount: number; status: string }>, horizonMonths = 3) {
    const months = Array.from({ length: horizonMonths }, (_, i) => addMonths(`${day.slice(0, 7)}-01`, i).slice(0, 7));
    const rows = months.map((month) => ({ month, scheduled: 0, asaas: 0, total: 0 }));
    const at = (month: string | null) => rows.find((r) => r.month === month);
    for (const c of contracts) {
        if (c.billing !== "mensal" || c.status !== "ativo") continue;
        for (const p of receiptPlan(c)) {
            if (p.dueDate < day) continue;
            const row = at(monthOf(p.dueDate));
            if (row) row.scheduled = round2(row.scheduled + p.amount);
        }
    }
    let overdue = 0;
    for (const r of asaasOpen) {
        if (r.status === "vencido") { overdue = round2(overdue + r.amount); continue; }
        const row = at(monthOf(r.dueDate));
        if (row) row.asaas = round2(row.asaas + r.amount);
    }
    for (const row of rows) row.total = round2(row.scheduled + row.asaas);
    return { months: rows, overdue };
}

/** Custos do mês no caixa: total pago e só os variáveis. */
export function monthCosts(expenses: Expense[], month: string) {
    const paid = expenses.filter((e) => e.status === "pago" && expenseCashMonth(e) === month);
    const total = round2(paid.reduce((t, e) => t + expenseValue(e), 0));
    const variableRows = paid.filter((e) => e.variable);
    const variable = round2(variableRows.reduce((t, e) => t + expenseValue(e), 0));
    const variableCategories = [...new Set(variableRows.map((e) => e.category || "Sem categoria"))].sort();
    return { total, variable, variableCategories };
}

/**
 * A receber pelo Asaas: "em aberto" = cobranças pendentes que vencem de hoje em
 * diante (por mês); "vencidos" = cobranças vencidas (ou pendentes com data passada).
 */
export function asaasReceivables(rows: Array<{ dueDate: string | null; amount: number; status: string; client: string | null }>, day: string, selectedMonth?: string, horizonMonths = 3) {
    // Com mês escolhido: "em aberto" mostra só esse mês (Pedro, 28/10); o mês seguinte se vê pelo filtro.
    const months = selectedMonth ? [selectedMonth] : Array.from({ length: horizonMonths }, (_, i) => addMonths(`${day.slice(0, 7)}-01`, i).slice(0, 7));
    const open = months.map((month) => ({ month, amount: 0, count: 0 }));
    const overdueList: Array<{ client: string | null; dueDate: string | null; amount: number }> = [];
    const openList: Array<{ client: string | null; dueDate: string | null; amount: number }> = [];
    for (const r of rows) {
        if (r.status !== "pendente" && r.status !== "vencido") continue;
        if (r.status === "vencido" || (r.dueDate && r.dueDate < day)) { overdueList.push({ client: r.client, dueDate: r.dueDate, amount: r.amount }); continue; }
        const slot = open.find((m) => m.month === monthOf(r.dueDate));
        if (!slot) continue;
        slot.amount = round2(slot.amount + r.amount); slot.count += 1;
        openList.push({ client: r.client, dueDate: r.dueDate, amount: r.amount });
    }
    overdueList.sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate)));
    openList.sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate)));
    return {
        open,
        openList,
        overdue: round2(overdueList.reduce((t, r) => t + r.amount, 0)),
        overdueList,
    };
}

/** Projeção de renovação do mês seguinte: contratos que terminam nele (sem sucessor) × ticket médio. */
export function nextMonthRenewalProjection(contracts: Contract[], day: string, ticket: number) {
    const next = addMonths(`${day.slice(0, 7)}-01`, 1).slice(0, 7);
    const successors = new Set(contracts.filter((c) => c.previousContractId != null).map((c) => String(c.previousContractId)));
    const list = contracts.filter((c) => c.status === "ativo" && monthOf(c.endDate) === next && !successors.has(String(c.id)))
        .sort((a, b) => a.endDate.localeCompare(b.endDate))
        .map((c) => ({ storeName: c.storeName, endDate: c.endDate }));
    return { month: next, count: list.length, ticket: round2(ticket), estimated: round2(list.length * ticket), list };
}

// ---------- Pagamentos e Custos (mesmas contas do financeiro antigo) ----------

export const isCashSource = (e: Pick<Expense, "fundingSource">) => String(e.fundingSource || "").trim() === "Caixa";

/** Mês do lançamento na aba Pagamentos: vencimento; se for "Caixa" e pago, a data de pagamento. */
export function paymentListMonth(e: Expense): string | null {
    if (isCashSource(e) && e.status === "pago") {
        const paid = monthOf(e.paidAt);
        if (paid && paid >= "2000-01") return paid;
    }
    return monthOf(e.dueDate) || monthOf(e.referenceMonth);
}

/** Pagamentos do mês: previsto, pago e em aberto (pendente ou vencido). */
export function paymentsSummary(expenses: Expense[], month: string) {
    const rows = expenses.filter((e) => e.status !== "cancelado" && paymentListMonth(e) === month);
    const planned = round2(rows.reduce((t, e) => t + expenseValue(e), 0));
    const paid = round2(rows.filter((e) => e.status === "pago").reduce((t, e) => t + expenseValue(e), 0));
    return { count: rows.length, planned, paid, open: round2(planned - paid) };
}

/**
 * Custos do mês: operacionais = lançamentos (pagos ou não) com fonte diferente de "Caixa";
 * saída do caixa (variável) = lançamentos pagos com fonte "Caixa".
 */
export function costsSummary(expenses: Expense[], month: string) {
    const rows = expenses.filter((e) => e.status !== "cancelado" && paymentListMonth(e) === month);
    const operational = round2(rows.filter((e) => !isCashSource(e)).reduce((t, e) => t + expenseValue(e), 0));
    const cashOutflow = round2(rows.filter((e) => isCashSource(e) && e.status === "pago").reduce((t, e) => t + expenseValue(e), 0));
    const cashPending = round2(rows.filter((e) => isCashSource(e) && e.status !== "pago").reduce((t, e) => t + expenseValue(e), 0));
    return { operational, cashOutflow, cashPending };
}

export interface FixedCost { id: number | string; status: string; startMonth: string | null; endMonth: string | null; dueDay: number | null; monthlyValue: number }

/** Custo fixo vigente no mês (ativo, começou e não terminou). */
export function fixedCostActiveIn(cost: FixedCost, month: string): boolean {
    const start = monthOf(cost.startMonth);
    const end = monthOf(cost.endMonth);
    return cost.status === "Ativo" && (!start || start <= month) && (!end || end >= month);
}

/** Vencimento do custo fixo no mês (dia limitado ao fim do mês). */
export function dueDateForMonth(month: string, dueDay: number | null): string {
    const [y, m] = month.split("-").map(Number);
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const day = Math.min(Math.max(1, dueDay || 1), last);
    return `${month}-${String(day).padStart(2, "0")}`;
}

// ---------- Cartões de crédito ----------

export interface CreditCard { id: number; name: string; creditLimit: number; closingDay: number; dueDay: number; active: boolean }
export interface CardExpense {
    cardId: number | null; purchaseDate: string | null; dueDate: string | null; status: string; value: number; description?: string | null; installmentNumber?: number | null; installmentTotal?: number | null;
    /** Já cobrado no cartão (compra/parcela lançada). Custo fixo só previsto (ainda sem compra) = false: não conta no limite. Padrão: true. */
    charged?: boolean;
}

/** Forma de pagamento de um cartão ("Cartão C6", "Cartão Asaas"). */
export const cardMethod = (card: Pick<CreditCard, "name">) => `Cartão ${card.name}`;

const dayIn = (month: string, day: number) => dueDateForMonth(month, day);

/**
 * Fechamento da fatura em que cai uma compra: compra antes do dia de fechamento
 * fecha no mesmo mês; no dia do fechamento ou depois, no mês seguinte
 * (ex.: Asaas fecha dia 05 — compra em 05/10 cai na fatura que fecha 05/11).
 */
export function cardClosingDate(purchaseDate: string, closingDay: number): string {
    const month = purchaseDate.slice(0, 7);
    const closing = dayIn(month, closingDay);
    return purchaseDate < closing ? closing : dayIn(addMonths(`${month}-01`, 1).slice(0, 7), closingDay);
}

/** Vencimento (data de pagamento) da fatura que fecha em `closingDate`. */
export function cardDueForClosing(closingDate: string, closingDay: number, dueDay: number): string {
    const month = closingDate.slice(0, 7);
    return dueDay > closingDay ? dayIn(month, dueDay) : dayIn(addMonths(`${month}-01`, 1).slice(0, 7), dueDay);
}

/** Data de pagamento de uma compra no cartão (vencimento da fatura em que ela cai). */
export function cardPaymentDate(purchaseDate: string, card: Pick<CreditCard, "closingDay" | "dueDay">): string {
    return cardDueForClosing(cardClosingDate(purchaseDate, card.closingDay), card.closingDay, card.dueDay);
}

/** Parcelas: uma por fatura, a partir do primeiro vencimento; centavos que sobram vão na última. */
export function installmentPlan(value: number, count: number, firstDue: string, dueDay: number): Array<{ number: number; dueDate: string; value: number }> {
    const n = Math.max(1, Math.min(48, Math.floor(count || 1)));
    const each = round2(value / n);
    return Array.from({ length: n }, (_, i) => ({
        number: i + 1,
        dueDate: i === 0 ? firstDue : dayIn(addMonths(`${firstDue.slice(0, 7)}-01`, i).slice(0, 7), dueDay),
        value: i === n - 1 ? round2(value - each * (n - 1)) : each,
    }));
}

/**
 * Resumo de cada cartão: usado = o que já foi cobrado e não pago (faturas abertas + parcelas já compradas);
 * custo fixo só previsto (ainda não cobrado) fica fora do limite (Pedro, 01/11). Ou seja:
 * disponível = limite − usado, fatura atual (próximo vencimento a partir de hoje),
 * próxima fatura e "gasto no mês" (compras com data de compra no mês — não mexe no caixa).
 */
export function cardsSummary(cards: CreditCard[], expenses: CardExpense[], day: string, month: string) {
    return cards.map((card) => {
        const mine = expenses.filter((e) => e.cardId === card.id && e.status !== "cancelado");
        const open = mine.filter((e) => e.status !== "pago");
        const charged = open.filter((e) => e.charged !== false);
        const used = round2(charged.reduce((t, e) => t + e.value, 0));
        // Fatura atual = a primeira em aberto que vence de hoje em diante; sem nenhuma, a que recebe as compras de hoje.
        const firstOpenDue = open.filter((e) => (e.dueDate || "") >= day).map((e) => String(e.dueDate)).sort()[0];
        const accumulating = cardPaymentDate(day, card);
        const current = firstOpenDue && firstOpenDue < accumulating ? firstOpenDue : accumulating;
        const nextDue = dayIn(addMonths(`${current.slice(0, 7)}-01`, 1).slice(0, 7), card.dueDay);
        const invoice = (due: string) => {
            const items = mine.filter((e) => e.dueDate === due);
            return { dueDate: due, total: round2(items.reduce((t, e) => t + e.value, 0)), count: items.length, paid: items.length > 0 && items.every((e) => e.status === "pago") };
        };
        const overdue = open.filter((e) => (e.dueDate || "") < day);
        const spentInMonth = round2(mine.filter((e) => monthOf(e.purchaseDate) === month).reduce((t, e) => t + e.value, 0));
        return {
            id: card.id, name: card.name, method: cardMethod(card), creditLimit: card.creditLimit, closingDay: card.closingDay, dueDay: card.dueDay, active: card.active,
            used, available: round2(card.creditLimit - used), usedPct: card.creditLimit > 0 ? Math.round((used / card.creditLimit) * 1000) / 10 : null,
            currentInvoice: invoice(current), nextInvoice: invoice(nextDue),
            overdue: round2(overdue.reduce((t, e) => t + e.value, 0)),
            futureInstallments: round2(charged.filter((e) => (e.dueDate || "") > nextDue).reduce((t, e) => t + e.value, 0)),
            spentInMonth,
        };
    });
}

// ---------- Realizado × projetado (Pedro, 01/11) ----------

export interface LoggedEntry extends Entry { source?: string | null; receiptId?: number | null; method?: string | null; id?: number | null; notes?: string | null }
export interface ReceivedCharge { id: number; paidAt: string | null; dueDate?: string | null; amount: number; status: string; client: string | null }

/**
 * Receita REALIZADA (dinheiro que de fato entrou), pela data do pagamento:
 *  - entradas lançadas no painel (manuais) e as importadas do financeiro antigo;
 *  - cobranças do Asaas recebidas/confirmadas.
 * Mês que tem entradas do financeiro antigo usa só elas (o antigo já anotava o que entrou
 * pelo Asaas): assim nada conta duas vezes. Cobrança ligada a uma entrada manual também não conta de novo.
 */
export function realizedEntries(entries: LoggedEntry[], received: ReceivedCharge[]): LoggedEntry[] {
    const legacyMonths = new Set(entries.filter((e) => e.source === "financeiro_legado").map((e) => monthOf(e.entryDate)));
    const linked = new Set(entries.map((e) => e.receiptId).filter((id): id is number => typeof id === "number"));
    const fromAsaas: LoggedEntry[] = [];
    for (const r of received) {
        if (r.status !== "recebido" && r.status !== "confirmado") continue;
        const day = r.paidAt || r.dueDate || null;
        const month = monthOf(day);
        if (!day || !month || legacyMonths.has(month) || linked.has(r.id)) continue;
        fromAsaas.push({ entryDate: day, amount: r.amount, contractModel: null, clientName: r.client, source: "asaas", receiptId: r.id, method: "Asaas" });
    }
    return [...entries, ...fromAsaas];
}

/**
 * PROJETADO do mês: o que já entrou + o que ainda deve entrar (a vencer no mês e, no mês atual,
 * os vencidos em aberto) − impostos − custos (pagos + pendentes do mês).
 */
/**
 * Projetado do mês: o que os CONTRATOS preveem no mês + parcelas vencidas de meses anteriores (só no mês atual).
 * Não usa as cobranças em aberto do Asaas (as assinaturas lá não têm data de fim). Se já entrou mais do que isso, vale o que entrou.
 */
export function projectedMonth(input: { realizedGross: number; contracted: number; overdue: number; paidCosts: number; pendingCosts: number; taxRate: number }) {
    const gross = round2(Math.max(input.realizedGross, input.contracted + input.overdue));
    const taxes = round2(gross * input.taxRate);
    const costs = round2(input.paidCosts + input.pendingCosts);
    const profit = round2(gross - taxes - costs);
    return {
        gross, taxes, costs, profit,
        margin: gross > 0 ? Math.round((profit / gross) * 1000) / 10 : null,
        receivable: round2(Math.max(0, gross - input.realizedGross)),
    };
}

// ---------- Imposto com vigência ----------

export interface TaxRate { effectiveMonth: string; rate: number }

/** Alíquota do mês: a última com vigência até o mês; sem nenhuma, o padrão. */
export function taxRateFor(month: string, rates: TaxRate[], fallback = 0.06): number {
    const valid = rates.filter((r) => monthOf(r.effectiveMonth) && String(monthOf(r.effectiveMonth)) <= month)
        .sort((a, b) => String(a.effectiveMonth).localeCompare(String(b.effectiveMonth)));
    return valid.length ? Number(valid[valid.length - 1].rate) : fallback;
}

export const BASE_TAX_MONTH = "2000-01-01";

/**
 * Valida criar/editar/excluir uma alíquota. Regras: sempre existe a alíquota base ("desde o início"),
 * que pode ser editada mas não excluída nem mudar de mês; não pode haver dois registros no mesmo mês.
 */
export function validateTaxRateChange(rates: Array<TaxRate & { id?: number }>, change: { action: "criar" | "editar" | "excluir"; id?: number; effectiveMonth?: string; rate?: number }): string | null {
    const current = change.id !== undefined ? rates.find((r) => r.id === change.id) : undefined;
    if (change.action !== "criar" && !current) return "Alíquota não encontrada.";
    const isBase = current && String(current.effectiveMonth).slice(0, 10) === BASE_TAX_MONTH;
    if (change.action === "excluir") return isBase ? "A alíquota base (desde o início) não pode ser excluída: sempre precisa existir uma." : null;
    if (change.rate === undefined || !Number.isFinite(change.rate) || change.rate < 0 || change.rate >= 1) return "Informe a alíquota em % (ex.: 6).";
    const month = isBase ? BASE_TAX_MONTH : String(change.effectiveMonth || "").slice(0, 10);
    if (!/^\d{4}-\d{2}-01$/.test(month)) return "Informe o mês a partir do qual vale.";
    if (!isBase && month <= BASE_TAX_MONTH) return "Mês inválido.";
    if (rates.some((r) => String(r.effectiveMonth).slice(0, 10) === month && r.id !== change.id)) return "Já existe uma alíquota para esse mês: edite ela em vez de criar outra.";
    return null;
}
