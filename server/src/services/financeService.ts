/**
 * Financeiro da Central (somente admin): entradas, saídas, DRE e KPIs.
 * Lê as tabelas fin_* (histórico importado do banco financeiro) + contratos.
 */
import { randomUUID } from "node:crypto";
import { supabase } from "../config/supabase";
import { isMissingTableError } from "./capacityRules";
import { ContractsService } from "./contractsService";
import { addMonths, contractedOfMonth } from "./contractsRules";
import { expenseCashMonth } from "./financeRules";
import { BASE_TAX_MONTH, CreditCard, Entry, Expense, LoggedEntry, TaxRate, projectedMonth, realizedEntries, taxRateFor, validateTaxRateChange, FixedCost, asaasReceivables, cardMethod, cardPaymentDate, cardsSummary, installmentPlan, buildDre, cashByMonth, costsSummary, dueDateForMonth, fixedCostActiveIn, monthCosts, mrrKpis, nextMonthRenewalProjection, paymentListMonth, paymentsSummary } from "./financeRules";

export class FinanceTablesMissingError extends Error {
    constructor() { super("As tabelas do Financeiro ainda não foram criadas neste banco."); }
}

const today = () => new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);

async function readAll(table: string, columns: string) {
    const rows: any[] = [];
    for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase.from(table).select(columns).order("id").range(from, from + 999);
        if (error) {
            if (isMissingTableError(error)) throw new FinanceTablesMissingError();
            throw error;
        }
        rows.push(...(data || []));
        if ((data || []).length < 1000) break;
    }
    return rows;
}

const EXPENSE_COLUMNS = "id, source, fixed_cost_id, funding_source, reference_month, due_date, paid_at, planned_value, actual_value, status, cost_class, category, description, payment_method, notes, purchase_date, card_id, payment_date_manual, installment_group, installment_number, installment_total, cost_type, legacy_id";
const CARD_COLUMNS = "id, name, credit_limit, closing_day, due_day, active";
const FIXED_COLUMNS = "id, legacy_id, description, category, cost_class, monthly_value, payment_method, due_day, start_month, end_month, status, funding_source, notes, card_id, cost_type";
const CLASSES = ["operacao", "crescimento", "protecao"];
const SOURCES = ["Caixa operacional", "Caixa"];
/** Tipo de custo (Pedro, 01/11): obrigatório nos cadastros. */
export const COST_TYPES = ["fixo", "variavel"];
const costTypeOf = (value: unknown) => (COST_TYPES.includes(String(value)) ? String(value) : null);
/** Formas de pagamento de saídas: Pix + um "Cartão <nome>" por cartão cadastrado. */
export const PAYMENT_METHODS = ["Pix", "Cartão C6", "Cartão Asaas"];
/** Formas de recebimento (entradas). */
export const ENTRY_METHODS = ["Pix", "Cartão", "Boleto"];

const toCard = (row: any): CreditCard => ({ id: Number(row.id), name: String(row.name), creditLimit: Number(row.credit_limit || 0), closingDay: Number(row.closing_day), dueDay: Number(row.due_day), active: row.active !== false });

/** Cartões cadastrados (vazio se a migration ainda não rodou). */
async function loadCards(): Promise<CreditCard[]> {
    const { data, error } = await supabase.from("fin_cards").select(CARD_COLUMNS).order("id");
    if (error) {
        if (isMissingTableError(error)) return [];
        throw error;
    }
    return (data || []).map(toCard);
}
/** Alíquotas com vigência (Financeiro › Configurações). Sem a tabela, usa fin_config.tax_rate. */
async function loadTaxRates(): Promise<Array<TaxRate & { id?: number; changedBy?: string | null; createdAt?: string | null; updatedAt?: string | null }>> {
    const { data, error } = await supabase.from("fin_tax_rates").select("id, effective_month, rate, changed_by, created_at, updated_at").order("effective_month");
    if (error) {
        if (isMissingTableError(error)) return [];
        throw error;
    }
    return (data || []).map((r: any) => ({ id: Number(r.id), effectiveMonth: String(r.effective_month), rate: Number(r.rate), changedBy: r.changed_by, createdAt: r.created_at, updatedAt: r.updated_at }));
}
const cardOf = (cards: CreditCard[], method: unknown) => cards.find((c) => cardMethod(c) === String(method || ""));
const methodsOf = (cards: CreditCard[]) => ["Pix", ...cards.filter((c) => c.active).map(cardMethod)];

function toExpense(row: any): Expense & { id: number; source: string; paymentMethod: string | null; notes: string | null; fixedCostId: number | null; purchaseDate: string | null; cardId: number | null; paymentDateManual: boolean; installmentNumber: number | null; installmentTotal: number | null; costType: string; installmentGroup: string | null; legacy: boolean } {
    return {
        id: row.id, source: row.source, fixedCostId: row.fixed_cost_id, referenceMonth: row.reference_month, dueDate: row.due_date, paidAt: row.paid_at,
        plannedValue: row.planned_value === null ? null : Number(row.planned_value), actualValue: row.actual_value === null ? null : Number(row.actual_value),
        status: row.status, costClass: row.cost_class, category: row.category, description: row.description,
        fundingSource: row.funding_source, variable: String(row.funding_source || "").trim() === "Caixa",
        paymentMethod: row.payment_method || null, notes: row.notes || null,
        purchaseDate: row.purchase_date || null, cardId: row.card_id === null || row.card_id === undefined ? null : Number(row.card_id),
        paymentDateManual: Boolean(row.payment_date_manual), installmentNumber: row.installment_number ?? null, installmentTotal: row.installment_total ?? null,
        costType: row.cost_type || (row.source === "custo_fixo" ? "fixo" : "variavel"),
        installmentGroup: row.installment_group ?? null, legacy: row.legacy_id !== null && row.legacy_id !== undefined,
    };
}

function toFixed(row: any): FixedCost & Record<string, any> {
    return {
        id: row.id, legacyId: row.legacy_id, description: row.description, category: row.category, costClass: row.cost_class,
        monthlyValue: Number(row.monthly_value || 0), paymentMethod: row.payment_method, dueDay: row.due_day,
        startMonth: row.start_month, endMonth: row.end_month, status: row.status, fundingSource: row.funding_source || "Caixa operacional", notes: row.notes,
        cardId: row.card_id ?? null, costType: row.cost_type || "fixo",
    };
}

const addDays = (day: string, n: number) => { const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

/** Lançamentos de cada linha da DRE (caixa): data, descrição e valor. */
function dreItems(realized: LoggedEntry[], expenseRows: any[], month: string) {
    const exp = expenseRows.map(toExpense).filter((e) => e.status === "pago" && expenseCashMonth(e) === month);
    const line = (cls: string) => exp.filter((e) => e.costClass === cls)
        .map((e) => ({ date: e.paidAt && e.paidAt >= "2000" ? e.paidAt : e.dueDate, description: e.description, category: e.category, value: Number(e.actualValue ?? e.plannedValue ?? 0) }))
        .sort((a, b) => String(a.date).localeCompare(String(b.date)));
    return {
        gross: realized.filter((r) => String(r.entryDate).startsWith(month)).map((r) => ({ date: r.entryDate, description: r.clientName || "Entrada", category: r.source === "asaas" ? "Asaas" : r.contractModel, value: Number(r.amount) }))
            .sort((a, b) => String(a.date).localeCompare(String(b.date))),
        operational: line("operacao"), growth: line("crescimento"), protection: line("protecao"),
    };
}

const monthParam = (value: unknown) => (/^\d{4}-\d{2}$/.test(String(value || "")) ? String(value) : new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 7));
const num = (value: unknown) => (value === "" || value === null || value === undefined || !Number.isFinite(Number(value)) ? null : Number(value));

export class FinanceService {
    /**
     * Gera/atualiza os lançamentos do mês a partir dos custos fixos vigentes
     * (como o financeiro antigo): não mexe nos já pagos; remove pendentes de
     * custos que deixaram de valer no mês.
     */
    static async renewPayments(month: string) {
        const [{ data: costs, error: costsError }, { data: existing, error: existingError }] = await Promise.all([
            supabase.from("fin_fixed_costs").select(FIXED_COLUMNS),
            supabase.from("fin_expenses").select("id, fixed_cost_id, status, manual_override").eq("reference_month", `${month}-01`).not("fixed_cost_id", "is", null),
        ]);
        if (costsError) throw costsError;
        if (existingError) throw existingError;
        const byCost = new Map((existing || []).map((row: any) => [Number(row.fixed_cost_id), row]));
        let created = 0, updated = 0, removed = 0;
        for (const raw of costs || []) {
            const cost = toFixed(raw);
            const current: any = byCost.get(Number(cost.id));
            if (!fixedCostActiveIn(cost, month)) {
                if (current && current.status === "pendente") {
                    const { error } = await supabase.from("fin_expenses").delete().eq("id", current.id);
                    if (error) throw error;
                    removed += 1;
                }
                continue;
            }
            const row = {
                fixed_cost_id: cost.id, reference_month: `${month}-01`, due_date: dueDateForMonth(month, cost.dueDay),
                description: cost.description, category: cost.category, cost_class: cost.costClass, planned_value: cost.monthlyValue,
                payment_method: cost.paymentMethod, funding_source: cost.fundingSource,
                ...(cost.cardId ? { card_id: cost.cardId } : {}),
                cost_type: cost.costType || "fixo",
            };
            if (!current) {
                const { error } = await supabase.from("fin_expenses").insert({ ...row, source: "custo_fixo", status: "pendente" });
                if (error) throw error;
                created += 1;
            } else if (current.status !== "pago" && !current.manual_override) {
                const { error } = await supabase.from("fin_expenses").update(row).eq("id", current.id);
                if (error) throw error;
                updated += 1;
            }
        }
        return { created, updated, removed };
    }

    /** Aba Pagamentos: lançamentos do mês (custos fixos + avulsos) e cards previsto/pago/em aberto. */
    static async payments(monthInput: unknown) {
        const month = monthParam(monthInput);
        await this.renewPayments(month);
        const rows = (await readAll("fin_expenses", EXPENSE_COLUMNS)).map(toExpense);
        const list = rows.filter((e) => e.status !== "cancelado" && paymentListMonth(e) === month)
            .sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate)) || a.id - b.id);
        const day = today();
        const soon = addDays(day, 7);
        const open = rows.filter((e) => e.status === "pendente" && e.dueDate);
        return {
            month, summary: paymentsSummary(rows, month), rows: list,
            attention: {
                overdue: open.filter((e) => String(e.dueDate) < day).sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate))),
                dueSoon: open.filter((e) => String(e.dueDate) >= day && String(e.dueDate) <= soon).sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate))),
            },
        };
    }

    /** Aba Custos: todos os custos fixos (inclusive inativos), avulsos do mês e cards. */
    static async costs(monthInput: unknown) {
        const month = monthParam(monthInput);
        const [fixedRows, expenseRows] = await Promise.all([readAll("fin_fixed_costs", FIXED_COLUMNS), readAll("fin_expenses", EXPENSE_COLUMNS)]);
        const fixed = fixedRows.map(toFixed).sort((a, b) => String(a.status).localeCompare(String(b.status)) || String(a.description).localeCompare(String(b.description), "pt-BR"));
        const expenses = expenseRows.map(toExpense);
        return {
            month,
            summary: { ...costsSummary(expenses, month), activeFixed: fixed.filter((c) => fixedCostActiveIn(c, month)).length, totalFixed: fixed.length },
            fixed,
            oneOff: expenses.filter((e) => e.source !== "custo_fixo" && paymentListMonth(e) === month),
        };
    }

    static async saveFixedCost(body: any, id?: string) {
        const cards = await loadCards();
        const methods = methodsOf(cards);
        const row: any = {
            description: String(body?.description || "").trim(), category: body?.category ? String(body.category) : null,
            cost_class: CLASSES.includes(body?.costClass) ? body.costClass : "operacao",
            monthly_value: num(body?.monthlyValue) ?? 0, payment_method: methods.includes(body?.paymentMethod) ? body.paymentMethod : null,
            card_id: cardOf(cards, body?.paymentMethod)?.id ?? null,
            cost_type: costTypeOf(body?.costType),
            due_day: Math.min(31, Math.max(1, num(body?.dueDay) ?? 5)),
            start_month: /^\d{4}-\d{2}/.test(String(body?.startMonth || "")) ? `${String(body.startMonth).slice(0, 7)}-01` : null,
            end_month: /^\d{4}-\d{2}/.test(String(body?.endMonth || "")) ? `${String(body.endMonth).slice(0, 7)}-01` : null,
            status: body?.status === "Inativo" ? "Inativo" : "Ativo",
            funding_source: SOURCES.includes(body?.fundingSource) ? body.fundingSource : "Caixa operacional",
            notes: body?.notes || null,
        };
        if (!row.description) return { errors: ["Informe a descrição do custo."] };
        if (!row.cost_type) return { errors: ["Informe o tipo de custo: Fixo ou Variável."] };
        if (!row.start_month) return { errors: ["Informe o mês de início."] };
        const result = id
            ? await supabase.from("fin_fixed_costs").update(row).eq("id", id).select("id").single()
            : await supabase.from("fin_fixed_costs").insert(row).select("id").single();
        if (result.error) throw result.error;
        await this.renewPayments(monthParam(body?.month));
        return { id: result.data?.id };
    }

    /**
     * Gasto avulso. Pix: data = pagamento. Cartão: data = compra; o pagamento é o
     * vencimento da fatura (calculado pelo ciclo do cartão, ou informado à mão) e
     * fica pendente até dar baixa na fatura. Parcelado: uma parcela por fatura.
     */
    static async saveOneOff(input: any, id?: string) {
        let body = input;
        if (id) {
            // Edição: o que não veio no corpo fica como estava (não zera categoria, tipo, fonte etc.).
            const { data: current, error: currentError } = await supabase.from("fin_expenses").select(EXPENSE_COLUMNS).eq("id", id).eq("source", "avulsa").single();
            if (currentError) throw currentError;
            const e = toExpense(current);
            const base = {
                date: (e.cardId ? e.purchaseDate : null) || e.dueDate, value: e.actualValue ?? e.plannedValue, description: e.description, category: e.category,
                costClass: e.costClass, costType: e.costType, status: e.status, paymentMethod: e.paymentMethod, fundingSource: e.fundingSource, notes: e.notes,
                paymentDate: e.paymentDateManual ? e.dueDate : undefined, paymentDateManual: e.paymentDateManual,
            };
            body = { ...base, ...Object.fromEntries(Object.entries(input || {}).filter(([, v]) => v !== undefined)) };
        }
        const date = String(body?.date || "");
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { errors: ["Informe a data do gasto."] };
        const value = num(body?.value);
        if (!value || value <= 0) return { errors: ["Informe o valor."] };
        const costType = costTypeOf(body?.costType);
        if (!costType) return { errors: ["Informe o tipo de custo: Fixo ou Variável."] };
        const cards = await loadCards();
        const methods = methodsOf(cards);
        const method = methods.includes(body?.paymentMethod) ? String(body.paymentMethod) : null;
        const card = cardOf(cards, method);
        const manualDate = /^\d{4}-\d{2}-\d{2}$/.test(String(body?.paymentDate || "")) && body?.paymentDateManual ? String(body.paymentDate) : null;
        const base: any = {
            source: "avulsa", description: String(body?.description || "").trim() || "Gasto avulso", category: body?.category || "Sem categoria",
            cost_class: CLASSES.includes(body?.costClass) ? body.costClass : "operacao",
            payment_method: method, funding_source: SOURCES.includes(body?.fundingSource) ? body.fundingSource : "Caixa operacional",
            notes: body?.notes || null, purchase_date: date, card_id: card?.id ?? null, payment_date_manual: Boolean(card && manualDate), cost_type: costType,
        };
        if (!card) {
            const status = body?.status === "pago" ? "pago" : "pendente";
            const row = { ...base, reference_month: `${date.slice(0, 7)}-01`, due_date: date, paid_at: status === "pago" ? date : null, planned_value: value, actual_value: value, status, installment_group: null, installment_number: null, installment_total: null };
            const result = id
                ? await supabase.from("fin_expenses").update(row).eq("id", id).eq("source", "avulsa").select("id").single()
                : await supabase.from("fin_expenses").insert(row).select("id").single();
            if (result.error) throw result.error;
            return { id: result.data?.id };
        }
        const firstDue = manualDate || cardPaymentDate(date, card);
        if (id) {
            // Edição muda só esta linha (numa compra parcelada, só esta parcela).
            const { data: current, error: readError } = await supabase.from("fin_expenses").select("status, paid_at").eq("id", id).single();
            if (readError) throw readError;
            const paid = current?.status === "pago";
            const row = { ...base, reference_month: `${firstDue.slice(0, 7)}-01`, due_date: firstDue, planned_value: value, actual_value: value, status: paid ? "pago" : "pendente", paid_at: paid ? current?.paid_at : null };
            const { error } = await supabase.from("fin_expenses").update(row).eq("id", id).eq("source", "avulsa");
            if (error) throw error;
            return { id };
        }
        const plan = installmentPlan(value, num(body?.installments) ?? 1, firstDue, card.dueDay);
        const group = plan.length > 1 ? randomUUID() : null;
        const rows = plan.map((p) => ({
            ...base, description: plan.length > 1 ? `${base.description} (${p.number}/${plan.length})` : base.description,
            reference_month: `${p.dueDate.slice(0, 7)}-01`, due_date: p.dueDate, paid_at: null, status: "pendente", planned_value: p.value, actual_value: p.value,
            installment_group: group, installment_number: plan.length > 1 ? p.number : null, installment_total: plan.length > 1 ? plan.length : null,
        }));
        const { data, error } = await supabase.from("fin_expenses").insert(rows).select("id");
        if (error) throw error;
        return { id: data?.[0]?.id, installments: rows.length, firstPayment: firstDue };
    }

    /** Edita UM lançamento (sem mexer no custo fixo). Pago também edita: valor, data do pagamento e forma. */
    static async updatePayment(id: string, body: any) {
        const value = num(body?.value);
        if (value === null || value < 0) return { errors: ["Informe o valor."] };
        const due = /^\d{4}-\d{2}-\d{2}$/.test(String(body?.dueDate || "")) ? String(body.dueDate) : undefined;
        const paidAt = /^\d{4}-\d{2}-\d{2}$/.test(String(body?.paidAt || "")) ? String(body.paidAt) : undefined;
        const { data: row, error: readError } = await supabase.from("fin_expenses").select("status").eq("id", id).single();
        if (readError) throw readError;
        const patch: any = { planned_value: value, manual_override: true, ...(due ? { due_date: due } : {}) };
        if (row?.status !== "pago") patch.actual_value = null;
        else {
            patch.actual_value = value;
            if (paidAt) patch.paid_at = paidAt;
        }
        if (body?.paymentMethod !== undefined) {
            const cards = await loadCards();
            if (!methodsOf(cards).includes(body.paymentMethod)) return { errors: ["Forma de pagamento inválida."] };
            patch.payment_method = body.paymentMethod;
            patch.card_id = cardOf(cards, body.paymentMethod)?.id ?? null;
        }
        const { error } = await supabase.from("fin_expenses").update(patch).eq("id", id);
        if (error) throw error;
        return { id };
    }

    /** Exclui um custo fixo: apaga os lançamentos pendentes dele; os já pagos ficam (sem vínculo). */
    static async deleteFixedCost(id: string) {
        const del = await supabase.from("fin_expenses").delete().eq("fixed_cost_id", id).eq("status", "pendente");
        if (del.error) throw del.error;
        const unlink = await supabase.from("fin_expenses").update({ fixed_cost_id: null }).eq("fixed_cost_id", id);
        if (unlink.error) throw unlink.error;
        const { error } = await supabase.from("fin_fixed_costs").delete().eq("id", id);
        if (error) throw error;
        return { id };
    }

    /** Exclui um gasto avulso (lançado à mão). Importado do financeiro antigo não exclui. Parcelado: `all` exclui todas as parcelas. */
    static async deleteOneOff(id: string, all = false) {
        const { data: row, error: readError } = await supabase.from("fin_expenses").select("id, source, legacy_id, installment_group").eq("id", id).single();
        if (readError) throw readError;
        if (row?.source !== "avulsa") return { errors: ["Só gasto avulso pode ser excluído aqui."] };
        if (row?.legacy_id !== null && row?.legacy_id !== undefined) return { errors: ["Lançamento importado do financeiro antigo: pode editar, mas não excluir."] };
        const query = all && row?.installment_group
            ? supabase.from("fin_expenses").delete().eq("installment_group", row.installment_group).eq("source", "avulsa")
            : supabase.from("fin_expenses").delete().eq("id", id).eq("source", "avulsa");
        const { data, error } = await query.select("id");
        if (error) throw error;
        return { id, deleted: (data || []).length };
    }

    /** Edita uma entrada (manual ou importada). Cobrança do Asaas não passa por aqui (é sincronizada). */
    static async updateEntry(id: string, body: any) {
        const patch: any = {};
        if (body?.date !== undefined) {
            if (!/^\d{4}-\d{2}-\d{2}$/.test(String(body.date))) return { errors: ["Informe a data da entrada."] };
            patch.entry_date = String(body.date);
        }
        if (body?.amount !== undefined) {
            const amount = num(body.amount);
            if (!amount || amount <= 0) return { errors: ["Informe o valor."] };
            patch.amount = amount;
        }
        if (body?.clientName !== undefined) patch.client_name = String(body.clientName || "").trim() || null;
        if (body?.contractModel !== undefined) patch.contract_model = body.contractModel === "TCV" ? "TCV" : body.contractModel === "MRR" ? "MRR" : null;
        if (body?.paymentMethod !== undefined) patch.payment_method = ENTRY_METHODS.includes(body.paymentMethod) ? body.paymentMethod : null;
        if (body?.notes !== undefined) patch.notes = body.notes || null;
        const { error } = await supabase.from("fin_entries").update(patch).eq("id", id);
        if (error) throw error;
        return { id };
    }

    /** Exclui uma entrada lançada à mão (importadas não excluem). */
    static async deleteEntry(id: string) {
        const { data: row, error: readError } = await supabase.from("fin_entries").select("id, source").eq("id", id).single();
        if (readError) throw readError;
        if (row?.source !== "manual") return { errors: ["Entrada importada: pode editar, mas não excluir."] };
        const { error } = await supabase.from("fin_entries").delete().eq("id", id).eq("source", "manual");
        if (error) throw error;
        return { id };
    }

    /** Volta um lançamento pago para pendente (desfaz a baixa). */
    static async unpay(id: string) {
        const { data: row, error: readError } = await supabase.from("fin_expenses").select("status, actual_value, planned_value").eq("id", id).single();
        if (readError) throw readError;
        if (row?.status !== "pago") return { errors: ["Esse lançamento não está pago."] };
        const { error } = await supabase.from("fin_expenses").update({ status: "pendente", paid_at: null, planned_value: row.actual_value ?? row.planned_value, actual_value: null, manual_override: true }).eq("id", id);
        if (error) throw error;
        return { id };
    }

    /** Configurações: alíquotas com vigência + registro de mudanças. */
    static async settings() {
        const rates = await loadTaxRates();
        const month = new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 7);
        const { data: log, error } = await supabase.from("fin_tax_rate_log").select("id, action, effective_month, rate, previous_month, previous_rate, changed_by, created_at").order("id", { ascending: false }).limit(50);
        if (error && !isMissingTableError(error)) throw error;
        return { currentTaxRate: taxRateFor(month, rates), month, taxRates: rates.slice().reverse(), log: log || [] };
    }

    private static async logTax(entry: { action: string; effective_month: string; rate: number | null; previous_month?: string | null; previous_rate?: number | null; changed_by: string | null }) {
        const { error } = await supabase.from("fin_tax_rate_log").insert(entry);
        if (error && !isMissingTableError(error)) throw error;
    }

    /** Cria uma alíquota a partir de um mês (meses anteriores continuam com a alíquota deles). */
    static async saveTaxRate(body: any, user: string | null) {
        const pct = num(body?.ratePct);
        const month = /^\d{4}-\d{2}$/.test(String(body?.effectiveMonth || "")) ? `${body.effectiveMonth}-01` : "";
        const rate = pct === null ? NaN : Math.round(pct * 100) / 10000;
        const rates = await loadTaxRates();
        const problem = validateTaxRateChange(rates, { action: "criar", effectiveMonth: month, rate });
        if (problem) return { errors: [problem] };
        const { error } = await supabase.from("fin_tax_rates").insert({ effective_month: month, rate, changed_by: user });
        if (error) throw error;
        await this.logTax({ action: "criou", effective_month: month, rate, changed_by: user });
        return { effectiveMonth: month.slice(0, 7), rate };
    }

    /** Edita uma alíquota (taxa e mês). A base ("desde o início") só muda a taxa. */
    static async updateTaxRate(id: string, body: any, user: string | null) {
        const pct = num(body?.ratePct);
        const rate = pct === null ? NaN : Math.round(pct * 100) / 10000;
        const rates = await loadTaxRates();
        const current = rates.find((r) => r.id === Number(id));
        const isBase = current && String(current.effectiveMonth).slice(0, 10) === BASE_TAX_MONTH;
        const month = isBase ? BASE_TAX_MONTH : /^\d{4}-\d{2}$/.test(String(body?.effectiveMonth || "")) ? `${body.effectiveMonth}-01` : "";
        const problem = validateTaxRateChange(rates, { action: "editar", id: Number(id), effectiveMonth: month, rate });
        if (problem) return { errors: [problem] };
        const { error } = await supabase.from("fin_tax_rates").update({ effective_month: month, rate, changed_by: user, updated_at: new Date().toISOString() }).eq("id", id);
        if (error) throw error;
        await this.logTax({ action: "editou", effective_month: month, rate, previous_month: current!.effectiveMonth, previous_rate: current!.rate, changed_by: user });
        return { id };
    }

    /** Exclui uma alíquota: a anterior volta a valer a partir daquele mês. A base não exclui. */
    static async deleteTaxRate(id: string, user: string | null) {
        const rates = await loadTaxRates();
        const problem = validateTaxRateChange(rates, { action: "excluir", id: Number(id) });
        if (problem) return { errors: [problem] };
        const current = rates.find((r) => r.id === Number(id))!;
        const { error } = await supabase.from("fin_tax_rates").delete().eq("id", id).neq("effective_month", BASE_TAX_MONTH);
        if (error) throw error;
        await this.logTax({ action: "excluiu", effective_month: current.effectiveMonth, rate: null, previous_rate: current.rate, changed_by: user });
        return { id };
    }

    /** Entrada manual, opcionalmente ligada a uma cobrança (fatura) do Asaas ou a um contrato. */
    static async createEntry(body: any) {
        const date = String(body?.date || "");
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { errors: ["Informe a data da entrada."] };
        const amount = num(body?.amount);
        if (!amount || amount <= 0) return { errors: ["Informe o valor."] };
        let clientName = String(body?.clientName || "").trim() || null;
        let contractId = num(body?.contractId);
        const receiptId = num(body?.receiptId);
        if (receiptId) {
            const { data: receipt } = await supabase.from("contract_receipts").select("id, contract_id, description").eq("id", receiptId).single();
            if (!receipt) return { errors: ["Cobrança não encontrada."] };
            contractId = contractId ?? receipt.contract_id ?? null;
            clientName = clientName || receipt.description || null;
        }
        const { data, error } = await supabase.from("fin_entries").insert({
            source: "manual", entry_date: date, amount, client_name: clientName, contract_id: contractId, contract_receipt_id: receiptId,
            contract_model: body?.contractModel === "TCV" ? "TCV" : body?.contractModel === "MRR" ? "MRR" : null,
            payment_method: ENTRY_METHODS.includes(body?.paymentMethod) ? body.paymentMethod : null, notes: body?.notes || null, created_by: body?.createdBy || null,
        }).select("id").single();
        if (error) throw error;
        return { id: data?.id };
    }

    /** Entradas do mês (para a aba Entradas e saídas, com busca na tela). */
    static async entries(monthInput: unknown) {
        const month = monthParam(monthInput);
        const rows = await readAll("fin_entries", "id, source, entry_date, amount, contract_model, client_name, payment_method, notes, contract_receipt_id");
        return rows.filter((r) => String(r.entry_date).startsWith(month)).sort((a, b) => String(b.entry_date).localeCompare(String(a.entry_date)));
    }

    /** Dar baixa: marca como pago, com data e valor realizado. */
    static async pay(id: string, body: any) {
        const paidAt = /^\d{4}-\d{2}-\d{2}$/.test(String(body?.paidAt || "")) ? String(body.paidAt) : new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);
        const value = num(body?.value);
        const { error } = await supabase.from("fin_expenses").update({ status: "pago", paid_at: paidAt, ...(value !== null ? { actual_value: value } : {}) }).eq("id", id);
        if (error) throw error;
        return { id };
    }

    /** Seção Cartões: limite, usado, disponível, fatura atual e próxima, gasto no mês. */
    static async cards(monthInput: unknown) {
        const month = monthParam(monthInput);
        const day = today();
        const [cards, rows] = await Promise.all([loadCards(), readAll("fin_expenses", EXPENSE_COLUMNS)]);
        const expenses = rows.map(toExpense).filter((e) => e.cardId !== null);
        const summary = cardsSummary(cards, expenses.map((e) => ({
            cardId: e.cardId, purchaseDate: e.purchaseDate || e.dueDate, dueDate: e.dueDate, status: e.status, value: Number(e.actualValue ?? e.plannedValue ?? 0),
            // Custo fixo sem data de compra = só previsto (ainda não cobrado): não entra no limite usado.
            charged: Boolean(e.purchaseDate) || e.source !== "custo_fixo",
        })), day, month);
        const items = (cardId: number, due: string) => expenses.filter((e) => e.cardId === cardId && e.dueDate === due && e.status !== "cancelado")
            .map((e) => ({ id: e.id, purchaseDate: e.purchaseDate, description: e.description, category: e.category, value: Number(e.actualValue ?? e.plannedValue ?? 0), status: e.status, installment: e.installmentTotal ? `${e.installmentNumber}/${e.installmentTotal}` : null, fixed: e.source === "custo_fixo" }))
            .sort((a, b) => String(a.purchaseDate).localeCompare(String(b.purchaseDate)));
        return {
            month, today: day, methods: methodsOf(cards),
            cards: summary.map((c) => ({ ...c, currentItems: items(c.id, c.currentInvoice.dueDate), nextItems: items(c.id, c.nextInvoice.dueDate) })),
        };
    }

    /** Formas de pagamento válidas (Pix + cartões ativos) e o ciclo de cada cartão, para os formulários. */
    static async paymentMethods() {
        const cards = await loadCards();
        return { methods: methodsOf(cards), cards: cards.filter((c) => c.active).map((c) => ({ ...c, method: cardMethod(c) })) };
    }

    /** Cria/edita um cartão (nome, limite, dia de fechamento e de vencimento). */
    static async saveCard(body: any, id?: string) {
        const name = String(body?.name || "").trim().replace(/^cart[ãa]o\s+/i, "");
        const limit = num(body?.creditLimit);
        const closing = num(body?.closingDay);
        const due = num(body?.dueDay);
        if (!name) return { errors: ["Informe o nome do cartão."] };
        if (limit === null || limit < 0) return { errors: ["Informe o limite."] };
        if (!closing || closing < 1 || closing > 31 || !due || due < 1 || due > 31) return { errors: ["Dia de fechamento e de vencimento entre 1 e 31."] };
        const row = { name, credit_limit: limit, closing_day: Math.floor(closing), due_day: Math.floor(due), active: body?.active !== false, updated_at: new Date().toISOString() };
        if (id) {
            const { data: before, error: readError } = await supabase.from("fin_cards").select("name").eq("id", id).single();
            if (readError) throw readError;
            const { error } = await supabase.from("fin_cards").update(row).eq("id", id);
            if (error) throw error;
            if (before?.name && before.name !== name) {
                // Renomeou: a forma de pagamento acompanha.
                for (const table of ["fin_expenses", "fin_fixed_costs"]) {
                    const { error: renameError } = await supabase.from(table).update({ payment_method: `Cartão ${name}` }).eq("card_id", id);
                    if (renameError) throw renameError;
                }
            }
            return { id };
        }
        const { data, error } = await supabase.from("fin_cards").insert(row).select("id").single();
        if (error) throw error;
        return { id: data?.id };
    }

    /** Dar baixa na fatura: marca como pagas todas as compras/parcelas do cartão com esse vencimento. */
    static async payInvoice(cardId: string, body: any) {
        const due = String(body?.dueDate || "");
        if (!/^\d{4}-\d{2}-\d{2}$/.test(due)) return { errors: ["Informe o vencimento da fatura."] };
        const paidAt = /^\d{4}-\d{2}-\d{2}$/.test(String(body?.paidAt || "")) ? String(body.paidAt) : today();
        const { data, error } = await supabase.from("fin_expenses").update({ status: "pago", paid_at: paidAt })
            .eq("card_id", cardId).eq("due_date", due).eq("status", "pendente").select("id, actual_value, planned_value");
        if (error) throw error;
        const total = Math.round((data || []).reduce((t: number, r: any) => t + Number(r.actual_value ?? r.planned_value ?? 0), 0) * 100) / 100;
        return { count: (data || []).length, total, paidAt };
    }

    /** Última sincronização do Asaas (para mostrar na tela). */
    static async asaasStatus() {
        const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
        const [{ data: runs }, { count }, events, deleted] = await Promise.all([
            supabase.from("integration_runs").select("kind, started_at, finished_at, ok, rows_read, rows_written, error").eq("integration", "asaas").eq("kind", "sync").order("id", { ascending: false }).limit(1),
            supabase.from("contract_receipts").select("id", { count: "exact", head: true }).eq("source", "asaas"),
            supabase.from("asaas_webhook_events").select("received_at, ok").order("id", { ascending: false }).limit(1),
            supabase.from("contract_receipts").select("id, payer_id, description, due_date, amount, deleted_at").not("deleted_at", "is", null).gte("deleted_at", since).order("deleted_at", { ascending: false }).limit(50),
        ]);
        const payerIds = [...new Set((deleted.data || []).map((r: any) => r.payer_id).filter(Boolean))];
        const { data: payers } = payerIds.length ? await supabase.from("payers").select("id, name").in("id", payerIds) : { data: [] as any[] };
        const payerName = new Map((payers || []).map((p: any) => [String(p.id), String(p.name)]));
        return {
            configured: Boolean(process.env.ASAAS_API_KEY?.trim()), lastRun: runs?.[0] || null, receipts: count || 0,
            webhook: {
                configured: Boolean(process.env.ASAAS_CONTRACTS_WEBHOOK_TOKEN?.trim()),
                lastEventAt: events.error ? null : (events.data?.[0] as any)?.received_at || null,
            },
            deletedRecent: (deleted.error ? [] : deleted.data || []).map((r: any) => ({
                client: (r.payer_id && payerName.get(String(r.payer_id))) || r.description || null, dueDate: r.due_date, amount: Number(r.amount), deletedAt: r.deleted_at,
            })),
        };
    }

    /** Sincroniza o Asaas sozinho se a última leitura tiver mais de 1 hora (falha não derruba a tela). */
    static async autoSyncAsaas() {
        if (!process.env.ASAAS_API_KEY?.trim()) return;
        const { data } = await supabase.from("integration_runs").select("started_at").eq("integration", "asaas").eq("kind", "sync").order("id", { ascending: false }).limit(1);
        const last = data?.[0]?.started_at ? Date.parse(String(data[0].started_at)) : 0;
        if (Date.now() - last < 60 * 60_000) return;
        const now = Date.now() - 3 * 3_600_000;
        const from = new Date(now - 120 * 86_400_000).toISOString().slice(0, 10);
        const to = new Date(now + 180 * 86_400_000).toISOString().slice(0, 10);
        await ContractsService.syncAsaas({ from, to }).catch((error) => console.warn("[Finance] Sync automático do Asaas falhou:", error?.response?.status || error?.message));
    }

    /** Central: KPIs gerais + séries dos últimos meses, num lugar só. */
    static async central(monthInput: unknown) {
        const month = monthParam(monthInput);
        const base: any = await FinanceService.overview({ month });
        const pay: any = await FinanceService.payments(month);
        return { month, kpis: base.kpis, projected: base.projected, dre: { ...base.dre, items: undefined }, dreByMonth: base.dreByMonth, cash: base.cash, receivables: base.receivables, payments: pay.summary, attention: pay.attention };
    }

    static async overview(params: { month?: string }) {
        const day = today();
        const month = /^\d{4}-\d{2}$/.test(String(params.month || "")) ? String(params.month) : day.slice(0, 7);
        const regime = "caixa" as const; // Pedro: só caixa
        await this.autoSyncAsaas();
        const [entryRows, expenseRows, config, contracts, asaasRows, linkedRows, legacy] = await Promise.all([
            readAll("fin_entries", "id, entry_date, amount, contract_model, client_name, legacy_contract_id, payment_method, source, contract_receipt_id, notes"),
            readAll("fin_expenses", EXPENSE_COLUMNS),
            supabase.from("fin_config").select("key, value"),
            ContractsService.loadContracts(),
            supabase.from("contract_receipts").select("id, contract_id, payer_id, due_date, amount, status, description, raw").in("status", ["pendente", "vencido"]),
            supabase.from("fin_entries").select("contract_receipt_id").not("contract_receipt_id", "is", null),
            supabase.from("fin_legacy_contracts").select("legacy_id, months"),
        ]);
        // Cobranças do Asaas que de fato foram pagas (recebidas/confirmadas): entram na receita REALIZADA.
        const { data: receivedRows, error: receivedError } = await supabase.from("contract_receipts")
            .select("id, payer_id, due_date, paid_at, amount, status, description").in("status", ["recebido", "confirmado"]);
        if (receivedError) throw receivedError;
        if (config.error) throw config.error;
        const defaultTax = Number((config.data || []).find((row: any) => row.key === "tax_rate")?.value ?? 0.06);
        const taxRates = await loadTaxRates();
        const taxOf = (m: string) => taxRateFor(m, taxRates, defaultTax);
        const taxRate = taxOf(month);
        const monthsByLegacy = new Map((legacy.data || []).map((row: any) => [Number(row.legacy_id), Number(row.months || 0)]));
        const logged: LoggedEntry[] = entryRows.map((row) => ({
            entryDate: String(row.entry_date), amount: Number(row.amount), contractModel: row.contract_model, clientName: row.client_name,
            months: row.legacy_contract_id ? monthsByLegacy.get(Number(row.legacy_contract_id)) ?? null : null,
            source: row.source, receiptId: row.contract_receipt_id === null || row.contract_receipt_id === undefined ? null : Number(row.contract_receipt_id), method: row.payment_method,
            id: Number(row.id), notes: row.notes ?? null,
        }));
        const expenses: Expense[] = expenseRows.map((row) => ({
            referenceMonth: row.reference_month, dueDate: row.due_date, paidAt: row.paid_at,
            plannedValue: row.planned_value === null ? null : Number(row.planned_value), actualValue: row.actual_value === null ? null : Number(row.actual_value),
            status: row.status, costClass: row.cost_class, category: row.category, description: row.description,
            fundingSource: row.funding_source, variable: String(row.funding_source || "").trim() === "Caixa",
        }));
        const cards = await loadCards();
        const cardSpend = cards.map((card) => ({
            name: card.name, method: cardMethod(card),
            value: Math.round(expenseRows.filter((r) => Number(r.card_id) === card.id && r.status !== "cancelado" && String(r.purchase_date || r.due_date || "").startsWith(month))
                .reduce((t, r) => t + Number(r.actual_value ?? r.planned_value ?? 0), 0) * 100) / 100,
        }));
        const { data: payerRows } = await supabase.from("payers").select("id, name");
        const payerName = new Map((payerRows || []).map((p: any) => [String(p.id), String(p.name)]));
        const paidByHand = new Set((linkedRows.data || []).map((r: any) => Number(r.contract_receipt_id)));
        // Receita realizada = entradas lançadas + Asaas recebido (sem contar duas vezes). DRE, lucro, margem e saldo usam só ela.
        const entries: LoggedEntry[] = realizedEntries(logged, (receivedRows || []).map((r: any) => ({
            id: Number(r.id), paidAt: r.paid_at, dueDate: r.due_date, amount: Number(r.amount), status: r.status,
            client: (r.payer_id && payerName.get(String(r.payer_id))) || r.description || null,
        })));
        const asaasOpen = (asaasRows.data || []).filter((r: any) => !paidByHand.has(Number(r.id))).map((r: any) => ({
            id: Number(r.id), dueDate: r.due_date, amount: Number(r.amount), status: r.status,
            client: (r.payer_id && payerName.get(String(r.payer_id))) || r.description || r.raw?.customer || null,
        }));
        const months = Array.from({ length: 6 }, (_, i) => addMonths(`${month}-01`, i - 5).slice(0, 7));
        const dre = buildDre({ month, regime, entries, expenses, taxRate });
        const kpis = mrrKpis(contracts, month); // MRR do mês escolhido: só quem tem parcela nele
        const costs = monthCosts(expenses, month);
        const costCards = costsSummary(expenses, month);
        const receivables = asaasReceivables(asaasOpen, day, month);
        const realizedGross = dre.gross;
        const pendingCosts = Math.round(expenses.filter((e) => e.status === "pendente" && String(e.referenceMonth || "").startsWith(month))
            .reduce((t, e) => t + Number(e.actualValue ?? e.plannedValue ?? 0), 0) * 100) / 100;
        const openThisMonth = receivables.open[0]?.amount || 0;
        // Projetado = contratos do mês + parcelas vencidas de MESES ANTERIORES (só no mês atual: é o que ainda pode entrar agora).
        const contracted = contractedOfMonth(contracts, month);
        const overdueForProjection = month === day.slice(0, 7)
            ? Math.round(receivables.overdueList.filter((r) => r.dueDate && r.dueDate < `${month}-01`).reduce((t, r) => t + r.amount, 0) * 100) / 100
            : 0;
        const projected = projectedMonth({
            realizedGross, contracted: contracted.total, overdue: overdueForProjection,
            paidCosts: Math.round((dre.operational + dre.growth + dre.protection) * 100) / 100, pendingCosts, taxRate,
        });
        const soonLimit = addDays(day, 7);
        const dueSoon = asaasOpen.filter((r: any) => r.status === "pendente" && r.dueDate && r.dueDate >= day && r.dueDate <= soonLimit)
            .sort((a: any, b: any) => String(a.dueDate).localeCompare(String(b.dueDate)));
        return {
            month, regime, taxRate,
            asaas: await this.asaasStatus(),
            kpis: {
                ...kpis, operationalCost: dre.operational, profit: dre.profit, margin: dre.margin,
                totalCost: costs.total, variableCost: costCards.cashOutflow, variableCategories: costs.variableCategories,
                receivableThisMonth: openThisMonth, overdue: receivables.overdue, openCostsThisMonth: pendingCosts,
                receivedThisMonth: realizedGross, receivedPctOfMrr: kpis.mrr > 0 ? Math.round((realizedGross / kpis.mrr) * 1000) / 10 : null,
                renewalNextMonth: nextMonthRenewalProjection(contracts, day, kpis.ticket),
                cardSpend,
            },
            projected: { ...projected, pendingCosts, paidCosts: Math.round((dre.operational + dre.growth + dre.protection) * 100) / 100, contracted, overdue: overdueForProjection },
            receivables: { ...receivables, dueSoon },
            openInvoices: asaasOpen.map((r: any) => ({ id: r.id, client: r.client, dueDate: r.dueDate, amount: r.amount, status: r.status })),
            dre: { ...dre, items: dreItems(entries, expenseRows, month) },
            dreByMonth: months.map((m) => {
                const d = buildDre({ month: m, regime, entries, expenses, taxRate: taxOf(m) });
                return { month: m, gross: d.gross, net: d.net, operational: d.operational, profit: d.profit, margin: d.margin };
            }),
            cash: cashByMonth(entries, expenses, months),
            entriesOfMonth: entries.filter((r) => String(r.entryDate).startsWith(month)).map((r) => ({
                id: r.id ?? null, date: r.entryDate, client: r.clientName, amount: Number(r.amount), model: r.contractModel, method: r.method || null, notes: r.notes ?? null,
                manual: r.source === "manual", asaas: r.source === "asaas", source: r.source || null,
            })),
            expensesOfMonth: expenseRows.filter((r) => String(r.reference_month || "").startsWith(month)).map((r) => ({
                ...toExpense(r), value: Number(r.actual_value ?? r.planned_value ?? 0), legacy: r.legacy_id !== null && r.legacy_id !== undefined,
            })),
        };
    }
}
