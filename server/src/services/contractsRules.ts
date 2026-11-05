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
    /** Desfecho explícito: em negociação ou não renovado (churn, com motivo). */
    renewalOutcome?: "em_negociacao" | "nao_renovado" | null;
    renewalOutcomeReason?: string | null;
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

export interface RenewalProjection {
    days: number;
    count: number;
    ticketMedio: number;
    estimated: number;
    prepaidNotRenewed: Array<{ id: Contract["id"]; storeName: string; endDate: string; value: number }>;
    items: Array<{ id: Contract["id"]; storeName: string; billing: Billing; endDate: string; value: number }>;
}

export interface ContractsSummary {
    activeCount: number;
    activeByBilling: Record<Billing, number>;
    /** MRR do mês = mensais com parcela no mês (pré-pago NÃO é espalhado em meses; no mês do fim o cliente não paga). */
    mrr: number;
    /** Pré-pagos que começaram no mês do dia: caixa realizado (até o Asaas entrar, pela data de início). */
    prepaidCashMonth: number;
    endingIn: { d30: number; d60: number; d90: number };
    projection: RenewalProjection[];
    renewalWindow: Array<{ id: Contract["id"]; storeName: string; endDate: string; value: number }>;
}

/** Já foi renovado = existe outro contrato apontando para ele. */
export function renewedIds(contracts: Contract[]): Set<string> {
    return new Set(contracts.filter((c) => c.previousContractId !== null && c.previousContractId !== undefined).map((c) => String(c.previousContractId)));
}

/**
 * Projeção de renovação: contratos ativos que vencem nos próximos N dias e
 * ainda não foram renovados; estimativa = quantidade × ticket médio
 * (MRR ÷ contratos mensais ativos). Destaca os pré-pagos ainda não renovados.
 */
export function renewalProjection(contracts: Contract[], day: string, days: number, ticket?: number): RenewalProjection {
    const renewed = renewedIds(contracts);
    const ending = contracts.filter((c) => isActiveOn(c, day) && c.endDate <= addDays(day, days) && !renewed.has(String(c.id)))
        .sort((a, b) => a.endDate.localeCompare(b.endDate));
    // Ticket médio (Pedro): MRR ÷ contratos mensais ativos.
    const ticketMedio = round2(ticket ?? mensalTicket(contracts, day));
    return {
        days,
        count: ending.length,
        ticketMedio,
        estimated: round2(ticketMedio * ending.length),
        prepaidNotRenewed: ending.filter((c) => c.billing === "pre_pago").map((c) => ({ id: c.id, storeName: c.storeName, endDate: c.endDate, value: contractTotal(c) })),
        items: ending.map((c) => ({ id: c.id, storeName: c.storeName, billing: c.billing, endDate: c.endDate, value: contractTotal(c) })),
    };
}

/**
 * Contratos mensais que TÊM PARCELA no mês (o cliente paga para trabalhar).
 * Ex.: começou em 04/11 → paga 04/11, 04/12 e 04/01 e encerra em 04/02 sem pagar: em fevereiro já não conta.
 * Não dá para contar com a renovação antes de ela virar um contrato novo.
 * A taxa de implantação não é recorrente (o mês dela não conta). Cancelado conta só até a data do cancelamento.
 */
export function mensaisDoMes(contracts: Contract[], monthOrDay: string): Contract[] {
    const month = monthOrDay.slice(0, 7);
    const paysIn = (c: Contract) => receiptPlan(c).some((p) =>
        p.dueDate.startsWith(month)
        && !(Number(c.setupFee || 0) > 0 && p.installment === 1)
        && (c.status !== "cancelado" || (!!c.cancelledAt && p.dueDate <= String(c.cancelledAt))));
    return contracts.filter((c) => c.billing === "mensal" && paysIn(c));
}

/**
 * Quanto os contratos preveem entrar no mês (o contrato é a fonte da verdade, não o Asaas — Pedro, 04/11/2026):
 * parcelas dos mensais com vencimento no mês (inclui a taxa de implantação) + pré-pagos (TCV) que começam no mês.
 * No mês do fim do contrato não há parcela. Cancelado conta só até a data do cancelamento.
 */
export function contractedOfMonth(contracts: Contract[], monthOrDay: string) {
    const month = monthOrDay.slice(0, 7);
    let mensal = 0, prepaid = 0, count = 0;
    for (const c of contracts) {
        const parcels = receiptPlan(c).filter((p) => p.dueDate.startsWith(month)
            && (c.status !== "cancelado" || (!!c.cancelledAt && p.dueDate <= String(c.cancelledAt))));
        if (!parcels.length) continue;
        const value = parcels.reduce((t, p) => t + p.amount, 0);
        if (c.billing === "pre_pago") prepaid += value; else mensal += value;
        count += 1;
    }
    return { total: round2(mensal + prepaid), mensal: round2(mensal), prepaid: round2(prepaid), count };
}

/** Ticket médio = MRR (mensais ativos) ÷ número de contratos mensais ativos. */
export function mensalTicket(contracts: Contract[], day: string): number {
    const mensais = contracts.filter((c) => c.billing === "mensal" && isActiveOn(c, day));
    return mensais.length ? mensais.reduce((t, c) => t + (c.monthlyValue || 0), 0) / mensais.length : 0;
}

/** KPIs: ativos no dia, MRR (só mensais), caixa de pré-pago do mês e projeção de renovação. */
export function summarizeContracts(contracts: Contract[], day: string, window?: { from: string; to: string }): ContractsSummary {
    const active = contracts.filter((contract) => isActiveOn(contract, day));
    const monthKey = day.slice(0, 7);
    const within = (days: number) => active.filter((contract) => contract.endDate <= addDays(day, days)).length;
    return {
        activeCount: active.length,
        activeByBilling: { pre_pago: active.filter((c) => c.billing === "pre_pago").length, mensal: active.filter((c) => c.billing === "mensal").length },
        mrr: round2(mensaisDoMes(contracts, monthKey).reduce((t, c) => t + (c.monthlyValue || 0), 0)), // só quem tem parcela no mês
        prepaidCashMonth: round2(contracts.filter((c) => c.billing === "pre_pago" && c.status !== "cancelado" && c.startDate.startsWith(monthKey)).reduce((t, c) => t + contractTotal(c), 0)),
        endingIn: { d30: within(30), d60: within(60), d90: within(90) },
        projection: [30, 60, 90].map((days) => renewalProjection(contracts, day, days)),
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
 * O que fazer com um evento do webhook do Asaas.
 * PAYMENT_*: grava a cobrança; PAYMENT_DELETED (ou payment.deleted) marca como excluída; PAYMENT_RESTORED volta ao status real.
 * Outros eventos (assinatura, transferência…): só registra.
 */
export function asaasWebhookAction(body: any): { action: "save"; deleted: boolean } | { action: "ignore"; reason: string } {
    const event = String(body?.event || "");
    if (!event.startsWith("PAYMENT_")) return { action: "ignore", reason: event ? `evento ${event} não é de cobrança` : "sem evento" };
    if (!body?.payment?.id) return { action: "ignore", reason: "evento sem cobrança" };
    if (event === "PAYMENT_RESTORED") return { action: "save", deleted: false };
    return { action: "save", deleted: event === "PAYMENT_DELETED" || body.payment.deleted === true };
}

/** Cobranças em aberto no painel que não vieram na listagem do Asaas: candidatas a terem sido excluídas (a listagem não traz as excluídas). */
export function missingFromAsaas(local: Array<{ asaas_payment_id: string | null; status: string; due_date: string | null }>, fetchedIds: Set<string>, range: { from: string; to: string }) {
    return local.filter((r) => !!r.asaas_payment_id && (r.status === "pendente" || r.status === "vencido")
        && !!r.due_date && r.due_date >= range.from && r.due_date <= range.to && !fetchedIds.has(String(r.asaas_payment_id)));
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

// ---------- Tela "Contratos" (sem financeiro) ----------

export type SignatureStatus = "assinado" | "aguardando" | "recusado" | "sem_documento" | "nao_conectado";

export const FORMAT_LABEL: Record<Billing, "TCV" | "MRR"> = { pre_pago: "TCV", mensal: "MRR" };

export function daysUntil(day: string, target: string): number {
    return Math.round((Date.parse(`${target}T12:00:00Z`) - Date.parse(`${day}T12:00:00Z`)) / 86_400_000);
}

/** Quantas renovações há na cadeia até este contrato (0 = contrato original). */
export function renewalNumber<T extends Contract>(contract: T, byId: Map<string, T>): number {
    let count = 0;
    let current: T | undefined = contract;
    const seen = new Set<string>();
    while (current && current.previousContractId != null && !seen.has(String(current.id))) {
        seen.add(String(current.id));
        count += 1;
        current = byId.get(String(current.previousContractId));
    }
    return count;
}

/**
 * Renovações (decisão explícita, sem "falsa sensação"):
 *  - renovado: existe contrato sucessor apontando para ele;
 *  - não renovado: marcado como "não renovado" (motivo) OU já passou do fim
 *    sem sucessor e sem estar "em negociação";
 *  - em negociação: marcado assim e ainda sem sucessor (não conta como renovado);
 *  - a decidir: termina em até 30 dias, sem sucessor nem desfecho.
 * Taxa = renovados ÷ decididos (só contratos cujo fim já passou ou que têm desfecho).
 */
export function renewalView<T extends Contract>(contracts: T[], day: string) {
    const byId = new Map(contracts.map((c) => [String(c.id), c]));
    const successorOf = new Map<string, T>();
    for (const c of contracts) if (c.previousContractId != null && byId.has(String(c.previousContractId))) successorOf.set(String(c.previousContractId), c);
    const renewedList: Array<{ storeName: string; previousId: Contract["id"]; previousEnd: string; contractId: Contract["id"]; start: string; end: string; format: "TCV" | "MRR"; renewalNumber: number }> = [];
    const notRenewed: Array<{ storeName: string; contractId: Contract["id"]; end: string; format: "TCV" | "MRR"; ended: boolean; daysLeft: number; reason: string | null; marked: boolean }> = [];
    const negotiating: Array<{ storeName: string; contractId: Contract["id"]; end: string; format: "TCV" | "MRR"; daysLeft: number; reason: string | null }> = [];
    const pending: Array<{ storeName: string; contractId: Contract["id"]; end: string; format: "TCV" | "MRR"; daysLeft: number }> = [];
    let decided = 0;
    let renewedDecided = 0;
    for (const c of contracts) {
        if (c.status === "cancelado") continue;
        const next = successorOf.get(String(c.id));
        const base = { storeName: c.storeName, contractId: c.id, end: c.endDate, format: FORMAT_LABEL[c.billing] };
        if (next) {
            renewedList.push({ storeName: next.storeName, previousId: c.id, previousEnd: c.endDate, contractId: next.id, start: next.startDate, end: next.endDate, format: FORMAT_LABEL[next.billing], renewalNumber: renewalNumber(next, byId) });
            decided += 1;
            renewedDecided += 1;
            continue;
        }
        const ended = c.endDate < day;
        if (c.renewalOutcome === "nao_renovado" || (ended && c.renewalOutcome !== "em_negociacao")) {
            notRenewed.push({ ...base, ended, daysLeft: daysUntil(day, c.endDate), reason: c.renewalOutcomeReason || null, marked: c.renewalOutcome === "nao_renovado" });
            decided += 1;
        } else if (c.renewalOutcome === "em_negociacao") {
            negotiating.push({ ...base, daysLeft: daysUntil(day, c.endDate), reason: c.renewalOutcomeReason || null });
        } else if (c.endDate <= addDays(day, 30)) {
            pending.push({ ...base, daysLeft: daysUntil(day, c.endDate) });
        }
    }
    renewedList.sort((a, b) => b.start.localeCompare(a.start));
    notRenewed.sort((a, b) => a.end.localeCompare(b.end));
    negotiating.sort((a, b) => a.end.localeCompare(b.end));
    pending.sort((a, b) => a.end.localeCompare(b.end));
    const timesByStore = new Map<string, number>();
    for (const r of renewedList) timesByStore.set(r.storeName, Math.max(timesByStore.get(r.storeName) || 0, r.renewalNumber));
    return {
        renewed: renewedList,
        notRenewed,
        negotiating,
        pending,
        renewedClients: timesByStore.size,
        decided,
        renewedDecided,
        renewalRate: decided ? Math.round((renewedDecided / decided) * 100) : null,
    };
}
