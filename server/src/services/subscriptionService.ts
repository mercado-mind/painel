import { supabase } from "../config/supabase";
import { AsaasService } from "./asaasService";
import { EmailService } from "./emailService";
import { LicenseService } from "./licenseService";
import { logSystemEvent } from "../utils/logger";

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

        // Se não existe registro, cria um registro padrão "free" no banco e envia e-mail de Boas-vindas
        if (!data) {
            console.log(`[SubscriptionService] Nenhum registro encontrado para ${userId}. Criando padrão Free.`);
            const { data: newData, error: insertError } = await supabase
                .from("subscriptions")
                .upsert({
                    user_id: userId,
                    tier: 'free',
                    status: 'active',
                    updated_at: new Date().toISOString()
                }, { onConflict: 'user_id' })
                .select("*")
                .single();

            if (!insertError) {
                // Enviar e-mail de Boas-vindas
                try {
                    const { data: authUser } = await supabase.auth.admin.getUserById(userId);
                    if (authUser?.user?.email) {
                        const name = authUser.user.user_metadata?.name || authUser.user.email.split('@')[0];
                        await EmailService.sendWelcomeEmail(authUser.user.email, name);
                    }
                } catch (emailErr) {
                    console.error("[SubscriptionService] Erro ao enviar e-mail de Boas-vindas:", emailErr);
                }
                return newData;
            }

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

                    // Se acabamos de ativar, enviar e-mail (fallback caso o webhook falhe ou no dev local)
                    try {
                        const { data: authUser } = await supabase.auth.admin.getUserById(userId);
                        if (authUser?.user?.email) {
                            const name = authUser.user.user_metadata?.name || authUser.user.email.split('@')[0];
                            await EmailService.sendSubscriptionConfirmed(authUser.user.email, name);
                        }
                    } catch (emailErr) {
                        console.error("[SubscriptionService] Erro ao enviar e-mail de confirmação no sync proativo:", emailErr);
                    }

                    logSystemEvent('info', `Pagamento detectado e plano PRO ativado para user ${userId}`, { method: 'sync_proativo' });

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
            // Se não for assinatura, pode ser uma cobrança avulsa (Licenças ou Recarga de IA)
            if (payment && (event === 'PAYMENT_CONFIRMED' || event === 'PAYMENT_RECEIVED')) {
                const paymentId = typeof payment === 'string' ? payment : payment.id;
                const extRef = typeof payment === 'string' ? '' : (payment.externalReference || '');
                
                if (extRef.startsWith('RECHARGE_')) {
                     console.log(`[SubscriptionService] Detectada Recarga de IA confirmada: ${paymentId}`);
                     await this.processRechargePayment(paymentId);
                     return;
                }

                console.log(`[SubscriptionService] Detectada cobrança avulsa (Licenças) confirmada: ${paymentId}. Encaminhando para LicenseService.`);
                await LicenseService.handlePaymentConfirmed(paymentId);
                return;
            }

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
                        billing_failure_date: null, // Limpa qualquer marcação de falha
                        updated_at: new Date().toISOString()
                    })
                    .eq("user_id", userId);

                // Enviar e-mail de Confirmação de Assinatura
                try {
                    const { data: authUser } = await supabase.auth.admin.getUserById(userId);
                    if (authUser?.user?.email) {
                        const name = authUser.user.user_metadata?.name || authUser.user.email.split('@')[0];
                        await EmailService.sendSubscriptionConfirmed(authUser.user.email, name);
                    }
                } catch (emailErr) {
                    console.error("[SubscriptionService] Erro ao enviar e-mail de confirmação:", emailErr);
                }

                logSystemEvent('info', `Assinatura confirmada via Webhook (Asaas): ${userId}`, { event, asaas_sub_id: asaasSubId });
                break;

            case 'PAYMENT_OVERDUE':
                console.log(`[SubscriptionService] Falha de pagamento detectada para usuário ${userId}`);
                // Marcamos a data da primeira falha para contar os 5 dias de graça
                const { data: currentSub } = await supabase
                    .from("subscriptions")
                    .select("billing_failure_date")
                    .eq("user_id", userId)
                    .single();

                await supabase
                    .from("subscriptions")
                    .update({
                        status: 'past_due',
                        billing_failure_date: currentSub?.billing_failure_date || new Date().toISOString(),
                        updated_at: new Date().toISOString()
                    })
                    .eq("user_id", userId);

                // Enviar e-mail de Falha no Pagamento (Recuperação)
                try {
                    const { data: authUser } = await supabase.auth.admin.getUserById(userId);
                    if (authUser?.user?.email) {
                        const name = authUser.user.user_metadata?.name || authUser.user.email.split('@')[0];
                        const gracePeriodExpiry = new Date(new Date().getTime() + 5 * 24 * 60 * 60 * 1000).toLocaleDateString('pt-BR');
                        await EmailService.sendPaymentFailed(authUser.user.email, name, gracePeriodExpiry);
                    }
                } catch (emailErr) {
                    console.error("[SubscriptionService] Erro ao enviar e-mail de falha:", emailErr);
                }

                logSystemEvent('warn', `Falha de pagamento (Atrasado) para user ${userId}`, { asaas_sub_id: asaasSubId });
                break;

            case 'PAYMENT_REFUNDED':
            case 'PAYMENT_CHARGEBACK_REQUESTED':
            case 'SUBSCRIPTION_DELETED':
            case 'SUBSCRIPTION_CANCELLED':
                console.log(`[SubscriptionService] Bloqueando acesso por cancelamento/reembolso: ${event} para ${userId}`);
                // Para cancelamento, mantemos o tier Pro se ainda estiver no prazo (current_period_end)
                // Mas para Estorno/Chargeback, bloqueamos imediatamente
                const isRefund = event.includes('REFUND') || event.includes('CHARGEBACK');

                await supabase
                    .from("subscriptions")
                    .update({
                        status: 'canceled',
                        tier: isRefund ? 'free' : undefined, // Se for estorno, volta pro free na hora
                        updated_at: new Date().toISOString()
                    })
                    .eq("user_id", userId);

                // Enviar e-mail de Encerramento (se for reembolso ou expiração total)
                if (isRefund || (event === 'SUBSCRIPTION_DELETED' && !isRefund)) {
                    try {
                        const { data: authUser } = await supabase.auth.admin.getUserById(userId);
                        if (authUser?.user?.email) {
                            const name = authUser.user.user_metadata?.name || authUser.user.email.split('@')[0];
                            await EmailService.sendAccessExpired(authUser.user.email, name);
                        }
                    } catch (emailErr) {
                        console.error("[SubscriptionService] Erro ao enviar e-mail de expiração:", emailErr);
                    }
                }

                logSystemEvent('warn', `Assinatura bloqueada/encerrada (${event}) para user ${userId}`, { asaas_sub_id: asaasSubId });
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
     * Cria um checkout de recarga avulsa de fotos
     */
    static async createRecharge(userId: string, data: {
        method: 'PIX' | 'CREDIT_CARD',
        quantity: number,
        remoteIp?: string,
        cpfCnpj?: string,
        creditCard?: any,
        creditCardHolderInfo?: any
    }) {
        let asaasCustomerId: string | null = null;

        // Tentar encontrar o customer pelo nosso banco
        const sub = await this.getUserSubscription(userId);
        
        const { data: authUser } = await supabase.auth.admin.getUserById(userId);
        const email = authUser?.user?.email || "";

        if (sub?.asaas_customer_id) {
            asaasCustomerId = sub.asaas_customer_id;
        } else {
            if (!email) throw new Error("Usuário não encontrado.");
            let asaasCustomer = await AsaasService.findCustomer(email);

            if (!asaasCustomer) {
                if (!data.cpfCnpj) {
                    throw new Error("CPF_REQUIRED");
                }
                // Tentativa de criar cliente com os dados fornecidos.
                asaasCustomer = await AsaasService.createCustomer({
                    name: authUser?.user?.user_metadata?.name || email.split('@')[0],
                    email: email,
                    cpfCnpj: data.cpfCnpj,
                });
            }
            asaasCustomerId = asaasCustomer.id;
            // Salvar
            await supabase.from("subscriptions").update({ asaas_customer_id: asaasCustomerId }).eq("user_id", userId);
        }

        const UNIT_PRICE = 5.00;
        const totalValue = Number((data.quantity * UNIT_PRICE).toFixed(2));

        // Injetar e-mail se estiver vindo cartão para garantir processamento
        if (data.creditCardHolderInfo && !data.creditCardHolderInfo.email) {
            data.creditCardHolderInfo.email = email;
        }

        const paymentResponse = await AsaasService.createPayment({
            customer: asaasCustomerId,
            billingType: data.method === 'PIX' ? 'PIX' : 'CREDIT_CARD',
            dueDate: new Date().toISOString().split('T')[0],
            value: totalValue,
            description: `Recarga de Créditos - ${data.quantity} Fotos (Estúdio Pro)`,
            externalReference: `RECHARGE_${userId}_${data.quantity}`, // Marca especial
            remoteIp: data.remoteIp,
            creditCard: data.creditCard,
            creditCardHolderInfo: data.creditCardHolderInfo
        });
        
        // Se já processou (sandbox de cartão, mas neste caso cartão a gente vai pra URl)
        if (paymentResponse.status === 'CONFIRMED' || paymentResponse.status === 'RECEIVED') {
            setTimeout(() => {
                this.processRechargePayment(paymentResponse.id).catch(err => console.error(err));
            }, 100);
        }

        return {
            paymentId: paymentResponse.id,
            status: paymentResponse.status,
            invoiceUrl: paymentResponse.invoiceUrl,
            pix: data.method === 'PIX' ? await AsaasService.getPaymentPixQrCode(paymentResponse.id) : null
        };
    }

    /**
     * Processa a confirmação de um pagamento de recarga
     */
    static async processRechargePayment(paymentId: string) {
        console.log(`[SubscriptionService] Processando recarga confirmada: ${paymentId}`);
        
        const payment = await AsaasService.getPayment(paymentId);
        if (!payment) {
            console.error(`[SubscriptionService] Pagamento ${paymentId} não encontrado no Asaas.`);
            throw new Error("Pagamento não encontrado no Asaas.");
        }

        console.log(`[SubscriptionService] Status do pagamento: ${payment.status}, Ref: ${payment.externalReference}`);

        // 1. Evitar transação duplicada
        const { data: existingTx } = await supabase
            .from("license_transactions")
            .select("id")
            .eq("transaction_id", paymentId)
            .maybeSingle();

        if (existingTx) {
            console.log(`[SubscriptionService] Transação ${paymentId} já foi processada anteriormente.`);
            return { processed: true, status: payment.status, added: false };
        }

        if (!payment.externalReference?.startsWith("RECHARGE_")) {
            console.log(`[SubscriptionService] Pagamento ${paymentId} não é uma recarga (Reference: ${payment.externalReference})`);
            return { processed: false, status: payment.status, added: false };
        }

        // Só processa se estiver pago ou confirmado
        if (!['RECEIVED', 'CONFIRMED'].includes(payment.status)) {
            console.log(`[SubscriptionService] Pagamento ${paymentId} ainda pendente: ${payment.status}`);
            return { processed: false, status: payment.status, added: false };
        }

        const parts = payment.externalReference.split("_");
        const userId = parts[1];
        const quantity = parseInt(parts[2], 10);
        const creditsToAdd = quantity * 200;

        console.log(`[SubscriptionService] Creditando ${creditsToAdd} para usuário ${userId}`);

        // 2. Adicionar créditos ao usuário (Usar paid_balance na tabela correta)
        let { data: currentCredits, error: fetchError } = await supabase
             .from("user_credits")
             .select("*")
             .eq("user_id", userId)
             .eq("credit_type", "estudio_pro")
             .maybeSingle();
             
        if (fetchError) {
            console.error(`[SubscriptionService] Erro ao buscar créditos:`, fetchError);
        }

        if (!currentCredits) {
             console.log(`[SubscriptionService] Usuário ${userId} não tem registro de créditos. Criando novo...`);
             const { error: insError } = await supabase
                 .from("user_credits")
                 .upsert({
                      user_id: userId,
                      credit_type: 'estudio_pro',
                      paid_balance: creditsToAdd,
                      free_balance: 0,
                      updated_at: new Date().toISOString()
                 }, { onConflict: ['user_id', 'credit_type'] });
             if (insError) console.error(`[SubscriptionService] Erro no insert:`, insError);
        } else {
             console.log(`[SubscriptionService] Atualizando saldo de ${userId}. Saldo atual pago: ${currentCredits.paid_balance}`);
             const { error: updError } = await supabase
                 .from("user_credits")
                 .update({
                      paid_balance: (Number(currentCredits.paid_balance) || 0) + creditsToAdd,
                      updated_at: new Date().toISOString()
                 })
                 .eq("user_id", userId)
                 .eq("credit_type", "estudio_pro");
             if (updError) console.error(`[SubscriptionService] Erro no update:`, updError);
        }

        // 3. Registrar a transação para não duplicar
        const { error: txError } = await supabase
             .from("license_transactions")
             .insert({
                  owner_id: userId,
                  amount: quantity,
                  transaction_id: paymentId
             });
        
        if (txError) console.error(`[SubscriptionService] Erro ao registrar transação:`, txError);
             
        logSystemEvent('info', `Recarga de créditos concluída para usuário ${userId}: +${creditsToAdd}`, { paymentId });
        console.log(`[SubscriptionService] Finalizado com sucesso para ${userId}`);
        return { processed: true, status: payment.status, added: true, creditsAdded: creditsToAdd };
    }

    /**
     * Busca informações de faturamento e histórico de faturas
     */
    static async getBillingInfo(userId: string) {
        const sub = await this.getUserSubscription(userId);
        if (!sub || !sub.asaas_customer_id) {
            return { subscription: sub, invoices: [] };
        }

        // Buscamos as cobranças pelo ID do CLIENTE, para pegar o histórico total (assinaturas passadas e atual)
        const invoices = await AsaasService.getCustomerPayments(sub.asaas_customer_id);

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

    /**
     * Cancela a assinatura (Interrompe renovação no Asaas)
     */
    static async cancelSubscription(userId: string) {
        const sub = await this.getUserSubscription(userId);
        if (!sub || !sub.asaas_subscription_id) {
            throw new Error("Assinatura não encontrada para cancelamento");
        }

        console.log(`[SubscriptionService] Solicitando cancelamento da assinatura ${sub.asaas_subscription_id} para o usuário ${userId}`);

        // 1. Deletar no Asaas para parar cobranças futuras
        await AsaasService.deleteSubscription(sub.asaas_subscription_id);

        // 2. No nosso banco, NÃO mudamos o tier para free imediatamente.
        // Apenas registramos que o status é canceled. 
        // A lógica de acesso (useAuth/Settings) vai permitir acesso se status === 'canceled' && current_period_end > hoje
        await supabase
            .from("subscriptions")
            .update({
                status: 'canceled',
                updated_at: new Date().toISOString()
            })
            .eq("user_id", userId);

        // Enviar e-mail de Confirmação de Cancelamento
        try {
            const { data: authUser } = await supabase.auth.admin.getUserById(userId);
            if (authUser?.user?.email) {
                const name = authUser.user.user_metadata?.name || authUser.user.email.split('@')[0];
                const accessUntil = sub.current_period_end ? new Date(sub.current_period_end).toLocaleDateString('pt-BR') : 'o fim do ciclo';
                await EmailService.sendSubscriptionCancelled(authUser.user.email, name, accessUntil);
            }
        } catch (emailErr) {
            console.error("[SubscriptionService] Erro ao enviar e-mail de cancelamento manual:", emailErr);
        }

        return { success: true, message: "Assinatura cancelada. Você terá acesso até o fim do período pago." };
    }
}
