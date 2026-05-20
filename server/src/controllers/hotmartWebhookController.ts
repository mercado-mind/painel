import { Request, Response } from "express";
import { supabase } from "../config/supabase";
import { EmailService } from "../services/emailService";
import { UserService } from "../services/userService";
import { logSystemEvent } from "../utils/logger";
import crypto from "crypto";

export class HotmartWebhookController {
    
    // Segredo da Hotmart. A Hotmart pode variar o nome do header enviado.
    private readonly WEBHOOK_SECRET = process.env.HOTMART_WEBHOOK_SECRET || "MERCADO_MIND_HOTMART_2024";

    async handleWebhook(req: Request, res: Response) {
        try {
            // 1. Validar segredo da Hotmart em qualquer header ou no hottok legado do body.
            if (!this.isAuthorizedHotmartRequest(req)) {
                console.warn(`[HotmartWebhook] 401 Unauthorized. Headers recebidos: ${Object.keys(req.headers).join(", ")}`);
                console.log("[HotmartWebhook] DEBUG - Body keys:", Object.keys(req.body || {}).join(", "));
                return res.status(401).json({ error: "Unauthorized", message: "Invalid Secret" });
            }

            const payload = req.body;
            const event = payload.event;
            const data = payload.data;

            // 2. Filtro de Segurança por ID do Produto
            const productId = data?.product?.id?.toString();
            const REQUIRED_PRODUCT_ID = "7582451";

            if (productId !== REQUIRED_PRODUCT_ID) {
                console.log(`[HotmartWebhook] Evento ignorado: Produto ID ${productId} não corresponde ao esperado (${REQUIRED_PRODUCT_ID}).`);
                return res.json({ message: "Produto não autorizado para este painel" });
            }

            console.log(`[HotmartWebhook] Evento recebido: ${event} para ${data.buyer?.email}`);

            switch (event) {
                case 'PURCHASE_APPROVED':
                    return await this.handlePurchaseApproved(data, res);
                
                case 'PURCHASE_REFUNDED':
                case 'PURCHASE_CHARGEBACK':
                    return await this.handlePurchaseRevoked(data, res, event);

                case 'PURCHASE_CANCELED':
                    console.log(`[HotmartWebhook] Tentativa de compra cancelada/falhou para ${data.buyer?.email}. Nenhuma ação tomada.`);
                    return res.json({ message: "Compra cancelada ignorada (sem revogação)" });

                default:
                    console.log(`[HotmartWebhook] Evento ${event} ignorado.`);
                    return res.json({ message: "Evento ignorado" });
            }

        } catch (error: any) {
            console.error("[HotmartWebhook] Fatal Error:", error);
            res.status(500).json({ error: "Internal Server Error" });
        }
    }

    private isAuthorizedHotmartRequest(req: Request): boolean {
        const expectedSecret = this.normalizeSecret(this.WEBHOOK_SECRET);
        if (!expectedSecret) return true;

        const receivedSecrets = [
            ...this.getHeaderValues(req.headers),
            req.body?.hottok
        ];

        return receivedSecrets.some((value) => this.normalizeSecret(value) === expectedSecret);
    }

    private getHeaderValues(headers: Request["headers"]): unknown[] {
        return Object.values(headers).flatMap((value) => Array.isArray(value) ? value : [value]);
    }

    private normalizeSecret(value: unknown): string {
        if (typeof value !== "string") return "";
        return value.trim();
    }

    private async handlePurchaseApproved(data: any, res: Response) {
        const buyer = data.buyer;
        if (!buyer?.email) return res.status(400).json({ error: "E-mail do comprador não encontrado" });

        const email = buyer.email.toLowerCase().trim();
        const name = buyer.name || email.split('@')[0];
        const phone = this.getBuyerPhone(buyer);
        const now = new Date().toISOString();

        try {
            // 1. Verificar se o usuário já existe
            const existingUser = await this.findAuthUserByEmail(email);

            if (existingUser) {
                console.log(`[HotmartWebhook] Usuário ${email} já existe. Renovando/Garantindo Role...`);

                await supabase.from("user_roles").upsert({
                    user_id: existingUser.id,
                    role: 'aluno_white_label',
                    user_name: name,
                    phone,
                    created_at: now,
                    is_active: true,
                    last_status_change_at: now
                }, { onConflict: 'user_id' });

                await supabase.from("subscriptions").upsert({
                    user_id: existingUser.id,
                    tier: 'free',
                    status: 'active',
                    customer_name: name,
                    customer_phone: phone,
                    updated_at: now
                }, { onConflict: 'user_id' });

                await logSystemEvent("info", `[Hotmart] Acesso Renovado com Sucesso: ${email}`, { 
                    user_id: existingUser.id, 
                    email, 
                    status: 'active'
                });

                return res.json({ success: true, message: "Acesso renovado com sucesso" });
            }

            // 2. Novo Usuário - Criar no Supabase Auth
            const password = crypto.randomBytes(6).toString("hex");
            const { data: authData, error: authError } = await supabase.auth.admin.createUser({
                email,
                password,
                email_confirm: true,
                user_metadata: {
                    name,
                    phone
                }
            });

            if (authError || !authData.user) {
                await logSystemEvent("error", `[Hotmart] Erro ao criar usuário no Auth: ${email}`, { error: authError });
                return res.status(500).json({ error: "Falha ao criar usuário no Auth" });
            }

            const userId = authData.user.id;

            // 3. Upsert Role e Assinatura (Upsert evita erro se Trigger já criou o perfil)
            const { error: roleError } = await supabase.from("user_roles").upsert({
                user_id: userId,
                role: 'aluno_white_label',
                user_name: name,
                phone,
                created_at: now,
                is_active: true,
                last_status_change_at: now
            }, { onConflict: 'user_id' });

            const { error: subError } = await supabase.from("subscriptions").upsert({
                user_id: userId,
                tier: 'free',
                status: 'active',
                customer_name: name,
                customer_phone: phone,
                updated_at: now
            }, { onConflict: 'user_id' });

            if (roleError || subError) {
                await logSystemEvent("error", `[Hotmart] Erro ao salvar registros no banco para: ${email}`, { roleError, subError });
                console.error("[HotmartWebhook] Erro DB:", { roleError, subError });
            }

            // 4. Enviar E-mail
            await EmailService.sendCourseStudentWelcomeEmail(email, name, password);

            await logSystemEvent("info", `[Hotmart] Cadastro Criado e E-mail enviado: ${email}`, { 
                user_id: userId, 
                email, 
                status: 'new_user_created'
            });
            
            return res.json({ success: true, message: "Usuário cadastrado com sucesso" });

        } catch (error: any) {
            console.error("[HotmartWebhook] Erro no processamento da compra:", error);
            await logSystemEvent("error", `[Hotmart] Falha crítica na Compra Aprovada: ${email}`, { error: error.message });
            return res.status(500).json({ error: "Internal Server Error during account creation" });
        }
    }

    private async handlePurchaseRevoked(data: any, res: Response, eventType: string) {
        const email = data.buyer?.email?.toLowerCase().trim();
        if (!email) return res.status(400).json({ error: "E-mail não encontrado para revogação" });

        try {
            console.log(`[HotmartWebhook] Buscando usuário para revogação: ${email}`);

            // 1. Buscar o usuário pelo e-mail
            const user = await this.findAuthUserByEmail(email);

            if (!user) {
                console.warn(`[HotmartWebhook] Usuário ${email} não encontrado no banco.`);
                await logSystemEvent("warn", `[Hotmart] Tentativa de revogação falhou: Usuário não existe: ${email}`, { event: eventType });
                return res.json({ message: "Usuário não encontrado, nada a excluir" });
            }

            const userId = user.id;

            // 2. Chamar a exclusão inteligente (Banco de Dados Cascade)
            const result = await UserService.deleteEntireUserHierarchy(userId);

            if (result.success) {
                await logSystemEvent("warn", `[Hotmart] Exclusão realizada com SUCESSO: ${email}`, { 
                    email, 
                    user_id: userId, 
                    event: eventType 
                });
                return res.json({ success: true, message: `Hierarquia de ${email} deletada com sucesso.` });
            } else {
                throw new Error("UserService retorno falha na exclusão");
            }

        } catch (error: any) {
            console.error("[HotmartWebhook] Erro na revogação:", error);
            await logSystemEvent("error", `[Hotmart] Falha crítica na Exclusão do usuário ${email}`, { error: error.message });
            return res.status(500).json({ error: "Internal Server Error during account revocation" });
        }
    }

    private async findAuthUserByEmail(email: string) {
        const normalizedEmail = email.toLowerCase().trim();
        const perPage = 1000;
        let page = 1;

        while (true) {
            const { data, error } = await supabase.auth.admin.listUsers({ page, perPage });
            if (error) throw error;

            const users = data.users as any[];
            const foundUser = users.find((user) => user.email?.toLowerCase().trim() === normalizedEmail);
            if (foundUser) return foundUser;

            if (users.length < perPage) return null;
            page += 1;
        }
    }

    private getBuyerPhone(buyer: any): string | null {
        if (buyer.checkout_phone_code && buyer.checkout_phone) {
            return `${buyer.checkout_phone_code}${buyer.checkout_phone}`;
        }

        return buyer.checkout_phone || null;
    }
}
