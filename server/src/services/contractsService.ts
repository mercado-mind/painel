/**
 * Contratos da Central (fase 1): leitura para a tela admin e sincronização
 * SOMENTE LEITURA com o Asaas (clientes e cobranças). Nunca cria, altera ou
 * cancela nada no Asaas.
 */
import { supabase } from "../config/supabase";
import { AsaasService } from "./asaasService";
import { AutentiqueDocument, AutentiqueService } from "./autentiqueService";
import { isMissingTableError } from "./capacityRules";
import {
    AsaasPayment,
    Contract,
    contractTotal,
    matchReceiptToContract,
    monthlyRecurring,
    onlyDigits,
    receiptFromAsaas,
    asaasWebhookAction,
    missingFromAsaas,
    FORMAT_LABEL,
    addDays,
    daysUntil,
    isActiveOn,
    receiptPlan,
    renewalNumber,
    renewalView,
    summarizeContracts,
    validateContract,
} from "./contractsRules";

export class ContractsTablesMissingError extends Error {
    constructor() { super("As tabelas de contratos ainda não foram criadas neste banco."); }
}

const CONTRACT_COLUMNS = "id, autentique_document_id, ml_token_id, store_name, payer_id, billing, kind, origin, total_value, monthly_value, months, setup_fee, notes, start_date, end_date, previous_contract_id, status, cancelled_at, cancel_reason, renewal_outcome, renewal_outcome_reason";

type ContractRow = Contract & { payerId: string | null; mlTokenId: string | null; origin: string; notes: string | null; autentiqueDocumentId: string | null };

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
        renewalOutcome: row.renewal_outcome || null,
        renewalOutcomeReason: row.renewal_outcome_reason || null,
        payerId: row.payer_id,
        mlTokenId: row.ml_token_id,
        autentiqueDocumentId: row.autentique_document_id || null,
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

    /**
     * Tela "Contratos" (sem financeiro): ativos, próximos vencimentos,
     * renovações e situação de assinatura (Autentique).
     */
    static async screen(day = todaySaoPaulo()) {
        const contracts = await this.loadContracts();
        const [{ data: stores, error: storesError }, documents] = await Promise.all([
            supabase.from("ml_tokens").select("id, client_name").not("client_name", "is", null).order("client_name"),
            AutentiqueService.documents().catch((error) => {
                console.warn("[Contracts] Autentique indisponível:", error?.message);
                return null;
            }),
        ]);
        if (storesError) throw storesError;
        const connected = AutentiqueService.connected() && documents !== null;
        const docById = new Map<string, AutentiqueDocument>((documents || []).map((doc) => [doc.id, doc]));
        const signature = (contract: ContractRow) => {
            if (!connected) return { status: "nao_conectado" as const, signers: [] };
            const doc = contract.autentiqueDocumentId ? docById.get(contract.autentiqueDocumentId) : undefined;
            return doc ? { status: doc.status, signers: doc.signers, documentName: doc.name } : { status: "sem_documento" as const, signers: [] };
        };
        const active = contracts.filter((c) => isActiveOn(c, day)).sort((a, b) => a.endDate.localeCompare(b.endDate));
        const byId = new Map(contracts.map((c) => [String(c.id), c]));
        const renewals = renewalView(contracts, day);
        const linked = new Set(contracts.map((c) => c.autentiqueDocumentId).filter(Boolean));
        return {
            day,
            autentique: { connected, unlinkedPending: (documents || []).filter((d) => d.status === "aguardando" && !linked.has(d.id)).map((d) => ({ id: d.id, name: d.name })) },
            counters: {
                active: active.length,
                endingIn30: active.filter((c) => c.endDate <= addDays(day, 30)).length,
                renewedClients: renewals.renewedClients,
                awaitingSignature: connected ? contracts.filter((c) => c.status === "ativo" && signature(c).status === "aguardando").length : null,
            },
            upcoming: active.slice(0, 5).map((c) => ({ id: c.id, storeName: c.storeName, endDate: c.endDate, daysRemaining: daysUntil(day, c.endDate) })),
            active: active.map((c) => ({
                id: c.id, storeName: c.storeName, mlTokenId: c.mlTokenId, format: FORMAT_LABEL[c.billing], kind: c.kind,
                startDate: c.startDate, endDate: c.endDate, daysRemaining: daysUntil(day, c.endDate), signature: signature(c),
                renewalNumber: renewalNumber(c, byId), renewalOutcome: c.renewalOutcome || null,
            })),
            renewals,
            contracts: contracts.map((c) => ({
                id: c.id, storeName: c.storeName, mlTokenId: c.mlTokenId, format: FORMAT_LABEL[c.billing], kind: c.kind, status: c.status,
                value: c.billing === "pre_pago" ? c.totalValue : c.monthlyValue, startDate: c.startDate, endDate: c.endDate,
                previousContractId: c.previousContractId ?? null, notes: c.notes, autentiqueDocumentId: c.autentiqueDocumentId,
                cancelledAt: c.cancelledAt ?? null, cancelReason: c.cancelReason ?? null,
                renewalNumber: renewalNumber(c, byId), renewalOutcome: c.renewalOutcome || null, renewalOutcomeReason: c.renewalOutcomeReason || null,
            })),
            stores: (stores || []).map((store: any) => ({ id: String(store.id), name: String(store.client_name) })),
        };
    }

    /** Cadastro/edição (formato TCV = pré-pago, MRR = mensal). Valor: TCV = total; MRR = mensalidade. */
    static async save(body: any, user: string | null, id?: string) {
        const billing = body?.format === "TCV" ? "pre_pago" : body?.format === "MRR" ? "mensal" : null;
        const value = Number(body?.value);
        const months = body?.startDate && body?.endDate ? Math.max(1, Math.round(daysUntil(String(body.startDate), String(body.endDate)) / 30.4)) : null;
        const { data: store } = body?.mlTokenId
            ? await supabase.from("ml_tokens").select("id, client_name").eq("id", String(body.mlTokenId)).maybeSingle()
            : { data: null };
        const candidate = {
            storeName: String(body?.storeName || store?.client_name || ""),
            billing: billing as any,
            kind: body?.kind === "renovacao" ? "renovacao" : "novo",
            totalValue: billing === "pre_pago" ? value : null,
            monthlyValue: billing === "mensal" ? value : null,
            startDate: body?.startDate, endDate: body?.endDate,
            previousContractId: body?.kind === "renovacao" ? body?.previousContractId : null,
        } as Partial<Contract>;
        const errors = validateContract(candidate);
        if (errors.length) return { errors };
        const row: any = {
            ml_token_id: store?.id || null, store_name: candidate.storeName, billing, kind: candidate.kind,
            total_value: candidate.totalValue, monthly_value: billing === "mensal" ? value : (months ? Math.round((value / months) * 100) / 100 : null),
            months, start_date: candidate.startDate, end_date: candidate.endDate,
            previous_contract_id: candidate.previousContractId || null, notes: body?.notes ? String(body.notes) : null,
            autentique_document_id: body?.autentiqueDocumentId ? String(body.autentiqueDocumentId) : null,
            updated_at: new Date().toISOString(),
        };
        if (id) {
            const { error } = await supabase.from("contracts").update(row).eq("id", id);
            if (error) throw error;
            return { id };
        }
        const { data, error } = await supabase.from("contracts").insert({ ...row, created_by: user }).select("id").single();
        if (error) throw error;
        if (candidate.previousContractId) {
            await supabase.from("contracts").update({ status: "renovado", updated_at: new Date().toISOString() }).eq("id", candidate.previousContractId).eq("status", "ativo");
        }
        return { id: data?.id };
    }

    /** Cancelar = situação + data + motivo (nunca exclui). */
    /**
     * Excluir contrato de teste. A regra fica no banco (delete_test_contract): só cancelado, sem nada no
     * financeiro e sem renovação ligada. Registra quem excluiu em system_logs.
     */
    static async remove(id: string, actor: string | null) {
        const contractId = Number(id);
        if (!Number.isInteger(contractId) || contractId <= 0) return { errors: ["Contrato inválido."] };
        const { data, error } = await supabase.rpc("delete_test_contract", { p_id: contractId, p_actor: actor || "desconhecido" });
        if (error) {
            if (/delete_test_contract/i.test(String(error.message))) return { errors: ["A exclusão de contrato ainda não foi ativada neste banco."] };
            throw error;
        }
        if (!data?.ok) return { errors: [String(data?.error || "Não foi possível excluir o contrato.")] };
        return { id: contractId, storeName: data.storeName, deleted: true };
    }

    static async cancel(id: string, body: any) {
        const date = String(body?.date || "");
        const reason = String(body?.reason || "").trim();
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !reason) return { errors: ["Informe a data e o motivo do cancelamento."] };
        const { error } = await supabase.from("contracts").update({ status: "cancelado", cancelled_at: date, cancel_reason: reason, updated_at: new Date().toISOString() }).eq("id", id);
        if (error) throw error;
        return { id };
    }

    /** Desfecho da renovação: "em_negociacao", "nao_renovado" (exige motivo) ou limpar (null). */
    static async setRenewalOutcome(id: string, body: any) {
        const outcome = body?.outcome === "em_negociacao" || body?.outcome === "nao_renovado" ? body.outcome : null;
        const reason = String(body?.reason || "").trim() || null;
        if (outcome === "nao_renovado" && !reason) return { errors: ["Informe o motivo de não ter renovado."] };
        const { error } = await supabase.from("contracts").update({
            renewal_outcome: outcome, renewal_outcome_reason: outcome ? reason : null,
            renewal_outcome_at: outcome ? todaySaoPaulo() : null, updated_at: new Date().toISOString(),
        }).eq("id", id);
        if (error) throw error;
        return { id, outcome };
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
            const customerName = new Map(customers.map((customer: any) => [String(customer.id), String(customer.name || "")]));
            const payments: AsaasPayment[] = await this.asaasList("/payments", { "dueDate[ge]": range.from, "dueDate[le]": range.to });
            const contracts = await this.loadContracts();
            const rows = payments.map((payment) => {
                const receipt = receiptFromAsaas(payment, payerByCustomer.get(String(payment.customer)) || null);
                receipt.description = customerName.get(String(payment.customer)) || receipt.description;
                const contract = matchReceiptToContract(receipt, contracts);
                // Veio na listagem = não está excluída (a listagem do Asaas não traz excluídas).
                return { ...receipt, contract_id: contract ? contract.id : null, raw: payment, updated_at: new Date().toISOString(), deleted_at: null };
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
                (result as any).deletedFound = await this.markDeletedMissing(new Set(payments.map((p) => String(p.id))), range);
            }
            await this.finishRun(run, true, customers.length + payments.length, options.dryRun ? 0 : rows.length);
            return result;
        } catch (error: any) {
            await this.finishRun(run, false, 0, 0, error?.response?.status ? `HTTP ${error.response.status}` : error?.message);
            throw error;
        }
    }

    /**
     * A listagem do Asaas não traz cobranças excluídas. As que estão em aberto no painel e sumiram da listagem
     * são consultadas uma a uma (GET, até 60 por vez): excluída (ou não encontrada) vira "cancelado" com deleted_at.
     */
    private static async markDeletedMissing(fetchedIds: Set<string>, range: { from: string; to: string }) {
        const { data, error } = await supabase.from("contract_receipts").select("id, asaas_payment_id, status, due_date")
            .eq("source", "asaas").in("status", ["pendente", "vencido"]).gte("due_date", range.from).lte("due_date", range.to);
        if (error) throw error;
        let found = 0;
        for (const row of missingFromAsaas((data || []) as any[], fetchedIds, range).slice(0, 60)) {
            let deleted = false;
            try {
                const response = await AsaasService.api.get(`/payments/${row.asaas_payment_id}`);
                deleted = response.data?.deleted === true;
            } catch (err: any) {
                deleted = err?.response?.status === 404;
                if (!deleted) continue; // falha de rede: tenta de novo na próxima sincronização
            }
            if (!deleted) continue;
            const { error: upError } = await supabase.from("contract_receipts").update({ status: "cancelado", deleted_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", (row as any).id);
            if (upError) throw upError;
            found += 1;
        }
        return found;
    }

    /**
     * Webhook do Asaas: registra todo evento (o mesmo evento reenviado entra uma vez só) e grava as cobranças.
     * Excluída no Asaas → status "cancelado" + deleted_at; restaurada → volta ao status real.
     */
    static async handleAsaasWebhook(body: any) {
        const eventId = body?.id ? String(body.id) : null;
        const event = String(body?.event || "desconhecido");
        const payment: AsaasPayment | undefined = body?.payment;
        // Registra o evento. Reenvio do mesmo evento: se já foi processado com sucesso, não faz de novo.
        let logged: { id: number } | null = null;
        const inserted = await supabase.from("asaas_webhook_events")
            .insert({ event_id: eventId, event, payment_id: payment?.id ? String(payment.id) : null, payload: body }).select("id").single();
        if (inserted.error?.code === "23505" && eventId) {
            const { data: previous } = await supabase.from("asaas_webhook_events").select("id, ok").eq("event_id", eventId).maybeSingle();
            if ((previous as any)?.ok === true) return { duplicate: true };
            logged = previous ? { id: Number((previous as any).id) } : null;
        } else if (inserted.error) {
            if (!isMissingTableError(inserted.error)) throw inserted.error;
        } else logged = inserted.data as any;
        const markLog = async (ok: boolean, error?: string) => {
            if (logged?.id) await supabase.from("asaas_webhook_events").update({ ok, error: error || null }).eq("id", logged.id);
        };
        const decision = asaasWebhookAction(body);
        if (decision.action === "ignore") { await markLog(true, decision.reason); return { ignored: true, reason: decision.reason }; }
        const run = await this.startRun("webhook");
        try {
            const { data: payers } = await supabase.from("payers").select("id").contains("asaas_customer_ids", [String(payment!.customer)]);
            const payerId = payers?.[0]?.id ? String(payers[0].id) : null;
            const receipt = receiptFromAsaas({ ...payment!, deleted: decision.deleted }, payerId);
            const contract = matchReceiptToContract(receipt, await this.loadContracts());
            const now = new Date().toISOString();
            const { error } = await supabase.from("contract_receipts").upsert({
                ...receipt, contract_id: contract ? contract.id : null, raw: body, updated_at: now, deleted_at: decision.deleted ? now : null,
            }, { onConflict: "asaas_payment_id" });
            if (error) throw error;
            await this.finishRun(run, true, 1, 1);
            await markLog(true);
            return { saved: true, deleted: decision.deleted, contractId: contract ? contract.id : null };
        } catch (error: any) {
            await this.finishRun(run, false, 1, 0, error?.message);
            await markLog(false, String(error?.message || error).slice(0, 500));
            throw error;
        }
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
