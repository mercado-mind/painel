/**
 * Contratos da Central (fase 1) — regras puras, sem banco.
 * Modelo do Pedro (27/10/2026):
 *  - pré-pago (TCV): o cliente paga o contrato inteiro adiantado, num pagamento só;
 *  - mensal: projeto com prazo (normalmente 6 meses), pago em parcelas mensais.
 * Data de fim obrigatória nos dois. Contrato não se exclui: cancela com data e motivo.
 */

export type Billing = "pre_pago" | "mensal";
export type ContractKind = "novo" | "conversao" | "renovacao" | "expansao";
export type ContractStatus = "ativo" | "encerrado" | "renovado" | "cancelado";

export interface Contract {
    id: number | string;
    storeName: string;
    billing: Billing;
    kind: ContractKind;
    totalValue: number | null;
    monthlyValue: number | null;
    months: number | null;
    /** Taxa de implantação do mensal: 1º pagamento; as parcelas começam no mês seguinte. */
    setupFee?: number | null;
    startDate: string; // YYYY-MM-DD
    endDate: string;   // YYYY-MM-DD
    status: ContractStatus;
    previousContractId?: number | string | null;
    cancelledAt?: string | null;
    cancelReason?: string | null;
}

export interface PlannedReceipt { dueDate: string; amount: number; installment: number; of: number }

const pad = (n: number) => String(n).padStart(2, "0");

/** Soma meses mantendo o dia (31/01 + 1 mês = 28/02 ou 29/02). */
export function addMonths(date: string, months: number): string {
    const [y, m, d] = date.split("-").map(Number);
    const target = new Date(Date.UTC(y, m - 1 + months, 1));
    const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
    return `${target.getUTCFullYear()}-${pad(target.getUTCMonth() + 1)}-${pad(Math.min(d, lastDay))}`;
}

/** Meses entre início e fim (arredonda pelo dia; mínimo 1). */
export function monthsBetween(start: string, end: string): number {
    const [y1, m1, d1] = start.split("-").map(Number);
    const [y2, m2, d2] = end.split("-").map(Number);
    let months = (y2 - y1) * 12 + (m2 - m1);
    if (d2 - d1 > 15) months += 1;
    if (d1 - d2 > 15) months -= 1;
    return Math.max(1, months);
}

export function contractMonths(contract: Pick<Contract, "months" | "startDate" | "endDate">): number {
    return contract.months && contract.months > 0 ? contract.months : monthsBetween(contract.startDate, contract.endDate);
}

const round2 = (value: number) => Math.round(value * 100) / 100;

/** Valor total do contrato: pré-pago = pacote; mensal = parcela × meses. */
export function contractTotal(contract: Contract): number {
    if (contract.billing === "pre_pago") return round2(contract.totalValue || 0);
    return round2(receiptPlan(contract).reduce((total, item) => total + item.amount, 0));
}

/** MRR do contrato: mensal = parcela; pré-pago = total ÷ meses (receita mensal equivalente). */
export function monthlyRecurring(contract: Contract): number {
    if (contract.billing === "mensal") return round2(contract.monthlyValue || 0);
    return round2((contract.totalValue || 0) / contractMonths(contract));
}

/** Plano de recebimentos: pré-pago = 1 pagamento no início; mensal = N parcelas mensais. */
export function receiptPlan(contract: Contract): PlannedReceipt[] {
    if (contract.billing === "pre_pago") return [{ dueDate: contract.startDate, amount: contractTotal(contract), installment: 1, of: 1 }];
    const months = contractMonths(contract);
    const setup = Number(contract.setupFee || 0) > 0 ? round2(Number(contract.setupFee)) : 0;
    // Com taxa de implantação: 1º pagamento = taxa; depois (meses − 1) parcelas.
    const installments = setup ? months - 1 : months;
    const offset = setup ? 1 : 0;
    const plan: PlannedReceipt[] = setup ? [{ dueDate: contract.startDate, amount: setup, installment: 1, of: months }] : [];
    for (let index = 0; index < installments; index += 1) {
        plan.push({ dueDate: addMonths(contract.startDate, index + offset), amount: round2(contract.monthlyValue || 0), installment: index + 1 + offset, of: months });
    }
    return plan;
}

/** Erros de cadastro (mesmas regras das constraints do banco, para a tela avisar antes). */
export function validateContract(contract: Partial<Contract>): string[] {
    const errors: string[] = [];
    if (!contract.storeName) errors.push("Informe a loja.");
    if (contract.billing !== "pre_pago" && contract.billing !== "mensal") errors.push("Formato deve ser pré-pago ou mensal.");
    if (!contract.startDate) errors.push("Informe a data de início.");
    if (!contract.endDate) errors.push("Informe a data de fim (obrigatória para pré-pago e mensal).");
    if (contract.startDate && contract.endDate && contract.endDate < contract.startDate) errors.push("A data de fim é antes do início.");
    if (contract.billing === "pre_pago" && !(Number(contract.totalValue) > 0)) errors.push("Pré-pago precisa do valor total.");
    if (contract.billing === "mensal" && !(Number(contract.monthlyValue) > 0)) errors.push("Mensal precisa do valor da parcela.");
    if (contract.kind === "renovacao" && !contract.previousContractId) errors.push("Renovação precisa apontar o contrato anterior.");
    if (contract.status === "cancelado" && (!contract.cancelledAt || !contract.cancelReason)) errors.push("Cancelamento exige data e motivo.");
    if (contract.setupFee && contract.billing !== "mensal") errors.push("Taxa de implantação só existe no mensal.");
    return errors;
}

export function isActiveOn(contract: Contract, day: string): boolean {
    return contract.status === "ativo" && contract.startDate <= day && contract.endDate >= day;
}

export interface ContractsSummary {
    activeCount: number;
    activeByBilling: Record<Billing, number>;
    mrr: number;
    mrrByBilling: Record<Billing, number>;
    endingIn: { d30: number; d60: number; d90: number };
    renewalWindow: Array<{ id: Contract["id"]; storeName: string; endDate: string; value: number }>;
}

/** KPIs: contratos ativos no dia, MRR e quem vence em 30/60/90 dias. */
export function summarizeContracts(contracts: Contract[], day: string, window?: { from: string; to: string }): ContractsSummary {
    const active = contracts.filter((contract) => isActiveOn(contract, day));
    const sum = (list: Contract[]) => round2(list.reduce((total, contract) => total + monthlyRecurring(contract), 0));
    const within = (days: number) => active.filter((contract) => contract.endDate <= addDays(day, days)).length;
    return {
        activeCount: active.length,
        activeByBilling: { pre_pago: active.filter((c) => c.billing === "pre_pago").length, mensal: active.filter((c) => c.billing === "mensal").length },
        mrr: sum(active),
        mrrByBilling: { pre_pago: sum(active.filter((c) => c.billing === "pre_pago")), mensal: sum(active.filter((c) => c.billing === "mensal")) },
        endingIn: { d30: within(30), d60: within(60), d90: within(90) },
        renewalWindow: window
            ? active.filter((c) => c.endDate >= window.from && c.endDate <= window.to)
                .sort((a, b) => a.endDate.localeCompare(b.endDate))
                .map((c) => ({ id: c.id, storeName: c.storeName, endDate: c.endDate, value: contractTotal(c) }))
            : [],
    };
}

export function addDays(day: string, days: number): string {
    const date = new Date(`${day}T12:00:00Z`);
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
}

// ---------- Asaas ----------

export type ReceiptStatus = "pendente" | "recebido" | "confirmado" | "vencido" | "estornado" | "cancelado";

/** Situação da cobrança do Asaas → situação do recebimento. */
export function mapAsaasStatus(status: string): ReceiptStatus {
    switch (String(status || "").toUpperCase()) {
        case "RECEIVED":
        case "RECEIVED_IN_CASH":
        case "DUNNING_RECEIVED":
            return "recebido";
        case "CONFIRMED":
            return "confirmado";
        case "OVERDUE":
        case "DUNNING_REQUESTED":
            return "vencido";
        case "REFUNDED":
        case "REFUND_REQUESTED":
        case "REFUND_IN_PROGRESS":
        case "CHARGEBACK_REQUESTED":
        case "CHARGEBACK_DISPUTE":
        case "AWAITING_CHARGEBACK_REVERSAL":
            return "estornado";
        case "DELETED":
            return "cancelado";
        default:
            return "pendente";
    }
}

export function onlyDigits(value: unknown): string {
    return String(value ?? "").replace(/\D/g, "");
}

export interface AsaasPayment {
    id: string;
    customer: string;
    value: number;
    netValue?: number;
    status: string;
    dueDate?: string;
    paymentDate?: string | null;
    clientPaymentDate?: string | null;
    billingType?: string;
    description?: string | null;
    deleted?: boolean;
}

/** Cobrança do Asaas → linha de contract_receipts (sem o contrato; ele é ligado depois). */
export function receiptFromAsaas(payment: AsaasPayment, payerId: string | null) {
    return {
        source: "asaas" as const,
        asaas_payment_id: String(payment.id),
        asaas_customer_id: String(payment.customer || ""),
        payer_id: payerId,
        status: payment.deleted ? "cancelado" : mapAsaasStatus(payment.status),
        amount: Number(payment.value || 0),
        net_amount: payment.netValue === undefined ? null : Number(payment.netValue),
        due_date: payment.dueDate || null,
        paid_at: payment.paymentDate || payment.clientPaymentDate || null,
        billing_type: payment.billingType || null,
        description: payment.description || null,
    };
}

/**
 * Liga um recebimento ao contrato do pagador: o contrato ativo (ou o mais
 * recente) cujo período contém o vencimento. Pagador com várias lojas e
 * vencimento ambíguo → null (fica para conferência).
 */
export function matchReceiptToContract<T extends Contract & { payerId?: string | null }>(
    receipt: { payer_id: string | null; due_date: string | null; amount: number },
    contracts: T[],
): T | null {
    if (!receipt.payer_id || !receipt.due_date) return null;
    const due = receipt.due_date;
    const candidates = contracts.filter((c) => c.payerId === receipt.payer_id && c.status !== "cancelado"
        && addDays(c.startDate, -10) <= due && c.endDate >= due);
    if (candidates.length <= 1) return candidates[0] || null;
    // Várias lojas do mesmo pagador: desempata pelo valor esperado da parcela/pacote.
    const byValue = candidates.filter((c) => Math.abs((c.billing === "mensal" ? (c.monthlyValue || 0) : contractTotal(c)) - receipt.amount) < 0.01);
    return byValue.length === 1 ? byValue[0] : null;
}
