import { supabase } from "../config/supabase";
import { AsaasService } from "./asaasService";

export class SubscriptionService {
    /**
     * Busca a assinatura atual do usuário no banco de dados local e sincroniza com Asaas se necessário
     */
    static async getUserSubscription(userId: string) {
        console.log(`[SubscriptionService] Buscando assinatura para usuário: ${userId}`);
        let { data, error } = await supabase
            .from("subscriptions")
            .select("*")
            .eq("user_id", userId)
            .single();

        if (error && error.code !== 'PGRST116') {
            console.error("[SubscriptionService] Erro ao buscar assinatura no banco:", error);
            throw error;
        }

        // Se não existe registro, retorna um objeto padrão "free"
        if (!data) {
            console.log(`[SubscriptionService] Nenhum registro encontrado para ${userId}. Retornando padrão Free.`);
            return { user_id: userId, tier: 'free', status: 'active' };
        }

        // Sincronização proativa com Asaas se tivermos um ID de assinatura
        if (data.asaas_subscription_id && (data.status === 'trialing' || data.tier === 'free')) {
            try {
                console.log(`[SubscriptionService] Sincronizando assinatura ${data.asaas_subscription_id} com Asaas...`);
                const asaasSub = await AsaasService.getSubscription(data.asaas_subscription_id);
                console.log(`[Asaas] Status atual na API: ${asaasSub.status}, Próximo Vencimento: ${asaasSub.nextDueDate}`);

                // Verificar se há pagamentos recebidos/confirmados
                const payments = await AsaasService.getSubscriptionPayments(data.asaas_subscription_id);
                const isPaid = payments.data?.some((p: any) => p.status === 'RECEIVED' || p.status === 'CONFIRMED');

                if (asaasSub.status === 'ACTIVE' || isPaid) {
                    console.log(`[SubscriptionService] Pagamento Detectado! Ativando PRO para ${userId}`);

                    // Atualizar status, tier e a DATA de vencimento (current_period_end)
                    await supabase
                        .from("subscriptions")
                        .update({
                            tier: 'pro',
                            status: 'active',
                            current_period_end: asaasSub.nextDueDate,
                            updated_at: new Date().toISOString()
                        })
                        .eq("user_id", userId);

                    // Recarregar os dados após o update
                    const { data: updatedData } = await supabase
                        .from("subscriptions")
                        .select("*")
                        .eq("user_id", userId)
                        .single();
                    data = updatedData;
                }
            } catch (syncError) {
                console.error("[SubscriptionService] Erro no sync manual:", syncError);
            }
        }

        return data;
    }

    /**
     * Atualiza o tier e status de um usuário após confirmação de pagamento
     */
    static async updateSubscriptionStatus(userId: string, tier: 'free' | 'pro' | 'full', status: 'active' | 'past_due' | 'canceled') {
        console.log(`[SubscriptionService] Atualizando status banco: User=${userId}, Tier=${tier}, Status=${status}`);
        const { error } = await supabase
            .from("subscriptions")
            .upsert({
                user_id: userId,
                tier,
                status,
                updated_at: new Date().toISOString()
            }, { onConflict: 'user_id' });

        if (error) {
            console.error("[SubscriptionService] Erro ao atualizar status:", error);
            throw error;
        }

        return true;
    }

    /**
     * Processa um webhook do Asaas
     */
    static async handleWebhook(payload: any) {
        const { event, payment, subscription } = payload;

        console.log(`[SubscriptionService] Recebido evento Asaas: ${event}`);

        // O Asaas envia o asaas_subscription_id de formas diferentes dependendo do evento
        let asaasSubId: string | null = null;

        if (typeof subscription === 'string') {
            asaasSubId = subscription;
        } else if (subscription && subscription.id) {
            asaasSubId = subscription.id;
        } else if (payment && payment.subscription) {
            asaasSubId = typeof payment.subscription === 'string' ? payment.subscription : payment.subscription.id;
        }

        if (!asaasSubId) {
            console.warn("[SubscriptionService] Webhook ignorado: ID de assinatura não identificado no payload", JSON.stringify(payload));
            return;
        }

        console.log(`[SubscriptionService] Processando evento para assinatura Asaas: ${asaasSubId}`);

        // Buscar quem é o dono desta assinatura no nosso banco
        const { data: subData, error } = await supabase
            .from("subscriptions")
            .select("user_id")
            .eq("asaas_subscription_id", asaasSubId)
            .single();

        if (error || !subData) {
            console.error("[SubscriptionService] Usuário não encontrado para assinatura Asaas:", asaasSubId);
            return;
        }

        const userId = subData.user_id;

        switch (event) {
            case 'PAYMENT_CONFIRMED':
            case 'PAYMENT_RECEIVED':
            case 'SUBSCRIPTION_CREATED':
                console.log(`[SubscriptionService] Ativando assinatura para usuário ${userId}`);
                // Extrair a próxima data de vencimento se disponível no payload
                const nextDueDate = typeof subscription !== 'string' ? subscription?.nextDueDate : null;

                await supabase
                    .from("subscriptions")
                    .update({
                        tier: 'pro',
                        status: 'active',
                        current_period_end: nextDueDate,
                        updated_at: new Date().toISOString()
                    })
                    .eq("user_id", userId);
                break;

            case 'PAYMENT_OVERDUE':
                console.log(`[SubscriptionService] Marcando assinatura como atrasada para usuário ${userId}`);
                await this.updateSubscriptionStatus(userId, 'pro', 'past_due');
                break;

            case 'SUBSCRIPTION_DELETED':
            case 'SUBSCRIPTION_CANCELLED':
                console.log(`[SubscriptionService] Cancelando assinatura para usuário ${userId}`);
                await this.updateSubscriptionStatus(userId, 'pro', 'canceled');
                break;
        }
    }

    /**
     * Cria um checkout para o usuário
     */
    static async createCheckout(userId: string, data: {
        billingType: 'CREDIT_CARD' | 'PIX',
        cpfCnpj: string,
        name: string,
        email: string,
        phone?: string,
        creditCard?: any,
        creditCardHolderInfo?: any,
        remoteIp?: string
    }) {
        // 1. Verificar se o cliente já existe no Asaas
        let asaasCustomer = await AsaasService.findCustomer(data.email);

        if (!asaasCustomer) {
            asaasCustomer = await AsaasService.createCustomer({
                name: data.name,
                email: data.email,
                cpfCnpj: data.cpfCnpj,
                phone: data.phone
            });
        }

        // 2. Criar a assinatura no Asaas
        // Valor fixo do plano Pro - Aqui poderíamos buscar de uma tabela de planos
        const PLAN_VALUE = 49.90;

        const subResponse = await AsaasService.createSubscription({
            customer: asaasCustomer.id,
            billingType: data.billingType === 'PIX' ? 'UNDEFINED' : 'CREDIT_CARD', // PIX usa QR code da primeira cobrança
            nextDueDate: new Date().toISOString().split('T')[0],
            value: PLAN_VALUE,
            cycle: 'MONTHLY',
            description: 'Mercado Mind - Plano Pro',
            creditCard: data.creditCard,
            creditCardHolderInfo: data.creditCardHolderInfo,
            remoteIp: data.remoteIp
        });

        // 3. Salvar o ID da assinatura no nosso banco para vincular ao Webhook futuramente
        await supabase
            .from("subscriptions")
            .upsert({
                user_id: userId,
                asaas_customer_id: asaasCustomer.id,
                asaas_subscription_id: subResponse.id,
                status: 'trialing', // Status inicial aguardando pagamento
                customer_name: data.name,
                customer_phone: data.phone,
                card_last_digits: data.creditCard ? data.creditCard.number.slice(-4) : null,
                card_brand: subResponse.creditCard?.brand || null,
                updated_at: new Date().toISOString()
            }, { onConflict: 'user_id' });

        // 4. Se for PIX, precisamos buscar o QR Code da primeira cobrança
        if (data.billingType === 'PIX') {
            const payments = await AsaasService.getSubscriptionPayments(subResponse.id);
            const firstPayment = payments.data[0];
            const pixData = await AsaasService.getPaymentPixQrCode(firstPayment.id);

            return {
                subscriptionId: subResponse.id,
                paymentId: firstPayment.id,
                pix: pixData
            };
        }

        return {
            subscriptionId: subResponse.id,
            status: subResponse.status
        };
    }

    /**
     * Busca informações de faturamento e histórico de faturas
     */
    static async getBillingInfo(userId: string) {
        const sub = await this.getUserSubscription(userId);
        if (!sub || !sub.asaas_subscription_id) {
            return { subscription: sub, invoices: [] };
        }

        const invoices = await AsaasService.getSubscriptionPayments(sub.asaas_subscription_id);

        return {
            subscription: sub,
            invoices: invoices.data || []
        };
    }

    /**
     * Atualiza o método de pagamento (cartão)
     */
    static async updatePaymentMethod(userId: string, data: {
        creditCard: any,
        creditCardHolderInfo: any,
        remoteIp?: string
    }) {
        const sub = await this.getUserSubscription(userId);
        if (!sub || !sub.asaas_subscription_id) {
            throw new Error("Assinatura não encontrada");
        }

        console.log(`[SubscriptionService] Atualizando cartão para o usuário ${userId} na assinatura ${sub.asaas_subscription_id}`);

        const subResponse = await AsaasService.updateSubscription(sub.asaas_subscription_id, {
            creditCard: data.creditCard,
            creditCardHolderInfo: data.creditCardHolderInfo,
            remoteIp: data.remoteIp
        });

        // Atualizar metadados do cartão e dados do cliente no nosso banco
        const { error } = await supabase
            .from("subscriptions")
            .update({
                card_last_digits: data.creditCard.number.slice(-4),
                card_brand: subResponse.creditCard?.brand || null,
                customer_name: data.creditCardHolderInfo.name,
                customer_phone: data.creditCardHolderInfo.phone,
                updated_at: new Date().toISOString()
            })
            .eq("user_id", userId);

        if (error) {
            console.error("[SubscriptionService] Erro ao atualizar banco após update de cartão:", error);
        }

        return subResponse;
    }
}
