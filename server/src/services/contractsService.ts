/**
 * Contratos da Central (fase 1): leitura para a tela admin e sincronização
 * SOMENTE LEITURA com o Asaas (clientes e cobranças). Nunca cria, altera ou
 * cancela nada no Asaas.
 */
import { supabase } from "../config/supabase";
import { AsaasService } from "./asaasService";
import { isMissingTableError } from "./capacityRules";
import {
    AsaasPayment,
    Contract,
    contractTotal,
    matchReceiptToContract,
    monthlyRecurring,
    onlyDigits,
    receiptFromAsaas,
    receiptPlan,
    summarizeContracts,
} from "./contractsRules";

export class ContractsTablesMissingError extends Error {
    constructor() { super("As tabelas de contratos ainda não foram criadas neste banco."); }
}

const CONTRACT_COLUMNS = "id, ml_token_id, store_name, payer_id, billing, kind, origin, total_value, monthly_value, months, setup_fee, notes, start_date, end_date, previous_contract_id, status, cancelled_at, cancel_reason";

type ContractRow = Contract & { payerId: string | null; mlTokenId: string | null; origin: string; notes: string | null };

function toContract(row: any): ContractRow {
    return {
        id: row.id,
        storeName: String(row.store_name),
        billing: row.billing,
        kind: row.kind,
        origin: row.origin,
        totalValue: row.total_value === null ? null : Number(row.total_value),
        monthlyValue: row.monthly_value === null ? null : Number(row.monthly_value),
        months: row.months,
        setupFee: row.setup_fee === null || row.setup_fee === undefined ? null : Number(row.setup_fee),
        notes: row.notes || null,
        startDate: row.start_date,
        endDate: row.end_date,
        status: row.status,
        previousContractId: row.previous_contract_id,
        cancelledAt: row.cancelled_at,
        cancelReason: row.cancel_reason,
        payerId: row.payer_id,
        mlTokenId: row.ml_token_id,
    };
}

const todaySaoPaulo = () => new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);

export class ContractsService {
    static async loadContracts(): Promise<ContractRow[]> {
        const { data, error } = await supabase.from("contracts").select(CONTRACT_COLUMNS).order("start_date");
        if (error) {
            if (isMissingTableError(error)) throw new ContractsTablesMissingError();
            throw error;
        }
        return (data || []).map(toContract);
    }

    /** Tela admin: KPIs, contratos com plano de recebimentos e o que já entrou. */
    static async overview(day = todaySaoPaulo()) {
        const contracts = await this.loadContracts();
        const [{ data: receipts, error: receiptsError }, { data: payers, error: payersError }] = await Promise.all([
            supabase.from("contract_receipts").select("id, contract_id, payer_id, source, status, amount, due_date, paid_at, billing_type, description"),
            supabase.from("payers").select("id, name, document_type"),
        ]);
        if (receiptsError) throw receiptsError;
        if (payersError) throw payersError;
        const payerName = new Map((payers || []).map((payer: any) => [String(payer.id), String(payer.name)]));
        const byContract = new Map<string, any[]>();
        for (const receipt of receipts || []) {
            const key = String((receipt as any).contract_id ?? "");
            byContract.set(key, [...(byContract.get(key) || []), receipt]);
        }
        const paid = (list: any[]) => list.filter((r) => r.status === "recebido" || r.status === "confirmado").reduce((t, r) => t + Number(r.amount || 0), 0);
        const monthKey = day.slice(0, 7);
        const monthReceipts = (receipts || []).filter((r: any) => String(r.due_date || r.paid_at || "").startsWith(monthKey));
        return {
            day,
            summary: summarizeContracts(contracts, day, { from: "2026-11-18", to: "2026-12-14" }),
            month: {
                key: monthKey,
                received: paid(monthReceipts),
                pending: monthReceipts.filter((r: any) => r.status === "pendente").reduce((t: number, r: any) => t + Number(r.amount || 0), 0),
                overdue: monthReceipts.filter((r: any) => r.status === "vencido").reduce((t: number, r: any) => t + Number(r.amount || 0), 0),
            },
            unlinkedReceipts: (byContract.get("") || []).length,
            contracts: contracts.map((contract) => {
                const list = byContract.get(String(contract.id)) || [];
                return {
                    ...contract,
                    payerName: contract.payerId ? payerName.get(String(contract.payerId)) || null : null,
                    total: contractTotal(contract),
                    mrr: contract.billing === "mensal" ? monthlyRecurring(contract) : 0,
                    plan: receiptPlan(contract),
                    received: paid(list),
                    receipts: list,
                };
            }),
        };
    }

    /** Busca paginada (somente GET) no Asaas. */
    private static async asaasList(path: string, params: Record<string, string | number>) {
        const items: any[] = [];
        for (let offset = 0; offset < 20_000; offset += 100) {
            const response = await AsaasService.api.get(path, { params: { ...params, offset, limit: 100 } });
            items.push(...(response.data?.data || []));
            if (!response.data?.hasMore) break;
        }
        return items;
    }

    /**
     * Sincronização somente leitura: clientes (liga ids do Asaas aos pagadores
     * pelo CPF/CNPJ) e cobranças no período (grava em contract_receipts e liga ao contrato).
     */
    static async syncAsaas(range: { from: string; to: string }, options: { dryRun?: boolean } = {}) {
        const run = await this.startRun("sync");
        try {
            const customers = await this.asaasList("/customers", {});
            const { data: payers, error } = await supabase.from("payers").select("id, document, asaas_customer_ids");
            if (error) throw error;
            const payerByDocument = new Map((payers || []).filter((p: any) => p.document).map((p: any) => [String(p.document), p]));
            const payerByCustomer = new Map<string, string>();
            const customerUpdates = new Map<string, Set<string>>();
            for (const customer of customers) {
                const payer: any = payerByDocument.get(onlyDigits(customer.cpfCnpj));
                if (!payer) continue;
                payerByCustomer.set(String(customer.id), String(payer.id));
                const ids = customerUpdates.get(String(payer.id)) || new Set<string>(payer.asaas_customer_ids || []);
                ids.add(String(customer.id));
                customerUpdates.set(String(payer.id), ids);
            }
            const payments: AsaasPayment[] = await this.asaasList("/payments", { "dueDate[ge]": range.from, "dueDate[le]": range.to });
            const contracts = await this.loadContracts();
            const rows = payments.map((payment) => {
                const receipt = receiptFromAsaas(payment, payerByCustomer.get(String(payment.customer)) || null);
                const contract = matchReceiptToContract(receipt, contracts);
                return { ...receipt, contract_id: contract ? contract.id : null, raw: payment, updated_at: new Date().toISOString() };
            });
            const result = {
                customers: customers.length,
                customersLinked: payerByCustomer.size,
                payments: payments.length,
                paymentsLinkedToContract: rows.filter((row) => row.contract_id !== null).length,
            };
            if (!options.dryRun) {
                for (const [payerId, ids] of customerUpdates) {
                    const { error: updateError } = await supabase.from("payers").update({ asaas_customer_ids: [...ids], updated_at: new Date().toISOString() }).eq("id", payerId);
                    if (updateError) throw updateError;
                }
                for (let index = 0; index < rows.length; index += 200) {
                    const { error: upsertError } = await supabase.from("contract_receipts").upsert(rows.slice(index, index + 200), { onConflict: "asaas_payment_id" });
                    if (upsertError) throw upsertError;
                }
            }
            await this.finishRun(run, true, customers.length + payments.length, options.dryRun ? 0 : rows.length);
            return result;
        } catch (error: any) {
            await this.finishRun(run, false, 0, 0, error?.response?.status ? `HTTP ${error.response.status}` : error?.message);
            throw error;
        }
    }

    /** Webhook de cobrança (PAYMENT_*): grava/atualiza o recebimento. */
    static async handleAsaasWebhook(body: any) {
        const payment: AsaasPayment | undefined = body?.payment;
        if (!payment?.id) return { ignored: true };
        const run = await this.startRun("webhook");
        const { data: payers } = await supabase.from("payers").select("id").contains("asaas_customer_ids", [String(payment.customer)]);
        const payerId = payers?.[0]?.id ? String(payers[0].id) : null;
        const receipt = receiptFromAsaas({ ...payment, deleted: String(body?.event) === "PAYMENT_DELETED" || payment.deleted }, payerId);
        const contract = matchReceiptToContract(receipt, await this.loadContracts());
        const { error } = await supabase.from("contract_receipts").upsert({ ...receipt, contract_id: contract ? contract.id : null, raw: body, updated_at: new Date().toISOString() }, { onConflict: "asaas_payment_id" });
        await this.finishRun(run, !error, 1, error ? 0 : 1, error?.message);
        if (error) throw error;
        return { saved: true, contractId: contract ? contract.id : null };
    }

    private static async startRun(kind: string) {
        const { data } = await supabase.from("integration_runs").insert({ integration: "asaas", kind }).select("id").single();
        return data?.id ?? null;
    }

    private static async finishRun(id: number | null, ok: boolean, read: number, written: number, error?: string) {
        if (!id) return;
        await supabase.from("integration_runs").update({ finished_at: new Date().toISOString(), ok, rows_read: read, rows_written: written, error: error || null }).eq("id", id);
    }
}
