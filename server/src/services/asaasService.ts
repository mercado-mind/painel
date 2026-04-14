import axios from "axios";

export class AsaasService {
    private static getConfiguration() {
        const apiKey = process.env.ASAAS_API_KEY || '';
        if (!apiKey) {
            console.warn("[AsaasService] ASAAS_API_KEY não encontrada no process.env!");
        }
        const isSandbox = apiKey.startsWith('$aact_hmlg');
        const baseURL = isSandbox
            ? 'https://sandbox.asaas.com/api/v3'
            : 'https://api.asaas.com/v3';

        return { apiKey, baseURL };
    }

    public static get api() {
        const { apiKey, baseURL } = this.getConfiguration();
        return axios.create({
            baseURL,
            headers: {
                'access_token': apiKey,
                'Content-Type': 'application/json'
            }
        });
    }

    /**
     * Busca um cliente pelo ID
     */
    static async getCustomer(id: string) {
        try {
            const response = await this.api.get(`/customers/${id}`);
            return response.data;
        } catch (error: any) {
            const asaasError = error.response?.data?.errors?.[0]?.description || error.response?.data?.error || error.message;
            console.error("[AsaasService] Erro ao buscar cliente por ID:", asaasError);
            throw new Error(asaasError);
        }
    }

    /**
     * Busca os detalhes de uma cobrança pelo ID
     */
    static async getPayment(id: string) {
        try {
            const response = await this.api.get(`/payments/${id}`);
            return response.data;
        } catch (error: any) {
            const asaasError = error.response?.data?.errors?.[0]?.description || error.response?.data?.error || error.message;
            console.error("[AsaasService] Erro ao buscar cobrança por ID:", asaasError);
            throw new Error(asaasError);
        }
    }

    /**
     * Busca um cliente pelo email ou CPF/CNPJ
     */
    static async findCustomer(query: string) {
        try {
            const response = await this.api.get(`/customers?email=${encodeURIComponent(query)}`);
            if (response.data.data && response.data.data.length > 0) {
                return response.data.data[0];
            }
            return null;
        } catch (error: any) {
            const asaasError = error.response?.data?.errors?.[0]?.description || error.response?.data?.error || error.message;
            console.error("[AsaasService] Erro ao buscar cliente:", asaasError);
            throw new Error(asaasError);
        }
    }

    /**
     * Cria um novo cliente no Asaas
     */
    static async createCustomer(data: { name: string, email: string, cpfCnpj: string, phone?: string }) {
        try {
            const response = await this.api.post('/customers', data);
            return response.data;
        } catch (error: any) {
            const asaasError = error.response?.data?.errors?.[0]?.description || error.response?.data?.error || error.message;
            console.error("[AsaasService] Erro ao criar cliente:", asaasError);
            throw new Error(asaasError);
        }
    }

    /**
     * Cria uma assinatura recorrente
     */
    static async createSubscription(data: {
        customer: string,
        billingType: 'CREDIT_CARD' | 'PIX' | 'BOLETO' | 'UNDEFINED',
        nextDueDate: string,
        value: number,
        cycle: 'MONTHLY' | 'YEARLY',
        description: string,
        creditCard?: any,
        creditCardHolderInfo?: any,
        remoteIp?: string
    }) {
        try {
            const response = await this.api.post('/subscriptions', data);
            return response.data;
        } catch (error: any) {
            const asaasError = error.response?.data?.errors?.[0]?.description || error.response?.data?.error || error.message;
            console.error("[AsaasService] Erro ao criar assinatura:", asaasError);
            throw new Error(asaasError);
        }
    }

    /**
     * Busca detalhes de uma assinatura
     */
    static async getSubscription(id: string) {
        try {
            const response = await this.api.get(`/subscriptions/${id}`);
            return response.data;
        } catch (error: any) {
            const asaasError = error.response?.data?.errors?.[0]?.description || error.response?.data?.error || error.message;
            console.error("[AsaasService] Erro ao buscar assinatura:", asaasError);
            throw new Error(asaasError);
        }
    }

    /**
     * Busca cobranças de uma assinatura
     */
    static async getSubscriptionPayments(id: string) {
        try {
            const response = await this.api.get(`/subscriptions/${id}/payments`);
            return response.data;
        } catch (error: any) {
            const asaasError = error.response?.data?.errors?.[0]?.description || error.response?.data?.error || error.message;
            console.error("[AsaasService] Erro ao buscar pagamentos da assinatura:", asaasError);
            throw new Error(asaasError);
        }
    }

    /**
     * Busca o QR Code de um pagamento PIX
     */
    static async getPaymentPixQrCode(paymentId: string) {
        try {
            const response = await this.api.get(`/payments/${paymentId}/pixQrCode`);
            return response.data;
        } catch (error: any) {
            const asaasError = error.response?.data?.errors?.[0]?.description || error.response?.data?.error || error.message;
            console.error("[AsaasService] Erro ao buscar QR Code PIX:", asaasError);
            throw new Error(asaasError);
        }
    }

    /**
     * Atualiza os dados de uma assinatura (incluindo cartão)
     */
    static async updateSubscription(id: string, data: any) {
        try {
            const response = await this.api.post(`/subscriptions/${id}`, data);
            return response.data;
        } catch (error: any) {
            const asaasError = error.response?.data?.errors?.[0]?.description || error.response?.data?.error || error.message;
            console.error("[AsaasService] Erro ao atualizar assinatura:", asaasError);
            throw new Error(asaasError);
        }
    }

    /**
     * Cancela uma assinatura no Asaas
     */
    static async deleteSubscription(id: string) {
        try {
            const response = await this.api.delete(`/subscriptions/${id}`);
            return response.data;
        } catch (error: any) {
            const asaasError = error.response?.data?.errors?.[0]?.description || error.response?.data?.error || error.message;
            console.error("[AsaasService] Erro ao cancelar assinatura no Asaas:", asaasError);
            throw new Error(asaasError);
        }
    }

    /**
     * Busca todas as cobranças de um cliente (Histórico Geral)
     */
    static async getCustomerPayments(customerId: string) {
        try {
            const response = await this.api.get(`/payments?customer=${customerId}`);
            return response.data;
        } catch (error: any) {
            const asaasError = error.response?.data?.errors?.[0]?.description || error.response?.data?.error || error.message;
            console.error("[AsaasService] Erro ao buscar histórico de pagamentos:", asaasError);
            throw new Error(asaasError);
        }
    }

    /**
     * Cria uma cobrança única (Pagamento avulso)
     */
    static async createPayment(data: {
        customer: string,
        billingType: 'CREDIT_CARD' | 'PIX' | 'BOLETO' | 'UNDEFINED',
        dueDate: string,
        value: number,
        description: string,
        externalReference?: string,
        creditCard?: any,
        creditCardHolderInfo?: any,
        remoteIp?: string,
        postalCode?: string,
        addressNumber?: string
    }) {
        try {
            const response = await this.api.post('/payments', data);
            return response.data;
        } catch (error: any) {
            const asaasError = error.response?.data?.errors?.[0]?.description || error.response?.data?.error || error.message;
            console.error("[AsaasService] Erro ao criar cobrança:", asaasError);
            throw new Error(asaasError);
        }
    }
}
