import { supabase } from "../config/supabase";
import { AsaasService } from "./asaasService";
import { logSystemEvent } from "../utils/logger";

export class LicenseService {
    /**
     * Busca o saldo de licenças do usuário
     */
    static async getUserLicenses(userId: string) {
        // 1. Calcula os slots realmente usados (clientes com linked_owner_id = userId)
        const { count } = await supabase
            .from("user_roles")
            .select("*", { count: 'exact', head: true })
            .eq("linked_owner_id", userId)
            .eq("role", "cliente_white_label");

        const actualUsed = count || 0;

        let { data, error } = await supabase
            .from("white_label_licenses")
            .select("*")
            .eq("owner_id", userId)
            .single();

        if (error && error.code !== 'PGRST116') {
            console.error("[LicenseService] Erro ao buscar saldo de licenças:", error);
            throw error;
        }

        if (!data) {
            // Verifica o papel do usuário antes de criar o registro
            const { data: roleData } = await supabase
                .from('user_roles')
                .select('role')
                .eq('user_id', userId)
                .single();

            // Só cria registro para alunos White Label
            if (roleData?.role === 'aluno_white_label') {
                const { data: newData } = await supabase
                    .from("white_label_licenses")
                    .insert({
                        owner_id: userId,
                        total_slots: 0,
                        used_slots: actualUsed
                    })
                    .select("*")
                    .single();
                return newData || { total_slots: 0, used_slots: actualUsed };
            }

            // Para outros usuários, retorna apenas o objeto padrão sem salvar no banco
            return { total_slots: 0, used_slots: 0 };
        } else if (data.used_slots !== actualUsed) {
            // Sincroniza se houver alguma divergência
            await supabase
                .from("white_label_licenses")
                .update({ used_slots: actualUsed })
                .eq("owner_id", userId);
            data.used_slots = actualUsed;
        }

        return data;
    }

    /**
     * Cria um checkout para compra de licenças (Pagamento Único)
     */
    static async createCheckout(userId: string, data: {
        billingType: 'CREDIT_CARD' | 'PIX',
        cpfCnpj: string,
        name: string,
        email: string,
        phone?: string,
        quantity: number,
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

        // 2. Calcular valor total
        const UNIT_PRICE = 39.90;
        const totalValue = Number((data.quantity * UNIT_PRICE).toFixed(2));

        // 3. Criar a cobrança no Asaas
        const paymentResponse = await AsaasService.createPayment({
            customer: asaasCustomer.id,
            billingType: data.billingType === 'PIX' ? 'PIX' : 'CREDIT_CARD',
            dueDate: new Date().toISOString().split('T')[0],
            value: totalValue,
            description: `Mercado Mind - Compra de ${data.quantity} Licença(s)`,
            externalReference: userId, // ESSENCIAL: Vincula a cobrança ao usuário
            creditCard: data.creditCard,
            creditCardHolderInfo: data.creditCardHolderInfo,
            remoteIp: data.remoteIp
        });

        // Se o pagamento for processado e aprovado imediatamente (ex: Cartão de Crédito/Sandbox)
        if (paymentResponse.status === 'CONFIRMED' || paymentResponse.status === 'RECEIVED') {
            // Dispara o processamento assíncrono para garantir que as licenças sejam dadas logo
            setTimeout(() => {
                this.handlePaymentConfirmed(paymentResponse.id).catch(err => console.error("Erro no processamento automático de licença:", err));
            }, 100);
        }

        return {
            paymentId: paymentResponse.id,
            status: paymentResponse.status,
            invoiceUrl: paymentResponse.invoiceUrl,
            pix: data.billingType === 'PIX' ? await AsaasService.getPaymentPixQrCode(paymentResponse.id) : null
        };
    }

    /**
     * Processa a confirmação de pagamento de licenças
     */
    static async handlePaymentConfirmed(paymentId: string) {
        console.log(`[LicenseService] Confirmando pagamento: ${paymentId}`);

        // 1. Garantir idempotência
        const { data: existingTx } = await supabase
            .from("license_transactions")
            .select("id")
            .eq("transaction_id", paymentId)
            .maybeSingle();

        if (existingTx) {
            console.log(`[LicenseService] Pagamento ${paymentId} já processado anteriormente.`);
            return;
        }

        // 2. Buscar a cobrança no Asaas para pegar a descrição e saber o owner_id
        const payment = await AsaasService.getPayment(paymentId);
        if (!payment) return;

        // Recuperar o userId do externalReference
        const userId = payment.externalReference;
        if (!userId) {
            console.warn(`[LicenseService] Cobrança ${paymentId} não possuía externalReference (userId).`);
            return;
        }

        // Calcular a quantidade de licenças baseada no valor pago
        const UNIT_PRICE = 39.90;
        const valuePaid = payment.value;
        const quantity = Math.round(valuePaid / UNIT_PRICE);

        // 3. Incrementar as licenças na tabela white_label_licenses
        // Usamos getUserLicenses para forçar a sincronia e garantir que o registro exista
        const currentLicenses = await this.getUserLicenses(userId);

        await supabase
            .from("white_label_licenses")
            .update({
                total_slots: currentLicenses.total_slots + quantity,
                updated_at: new Date().toISOString()
            })
            .eq("owner_id", userId);

        // 4. Registrar a transação
        const { error: txError } = await supabase
            .from("license_transactions")
            .insert({
                owner_id: userId,
                amount: quantity,
                transaction_id: paymentId
            });
            
        if (txError) {
             console.error("[LicenseService] Erro ao registrar transação (pode causar dup):", txError);
        }

        logSystemEvent('info', `Licenças creditadas para usuário ${userId}: +${quantity}`, { paymentId });
    }
}
