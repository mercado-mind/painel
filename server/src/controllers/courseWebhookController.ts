import { Request, Response } from "express";
import { supabase } from "../config/supabase";
import { EmailService } from "../services/emailService";
import { logSystemEvent } from "../utils/logger";
import crypto from "crypto";

export class CourseWebhookController {
    
    // Header validado (Pode ser passado por ENV ou usado esse padrao)
    private readonly WEBHOOK_SECRET = process.env.COURSE_WEBHOOK_SECRET || "MERCADO_MIND_COURSE_HOOK_VIP";

    async handleCoursePurchase(req: Request, res: Response) {
        try {
            // 1. Validar Header
            const authHeader = req.headers["x-course-webhook-key"];
            if (authHeader !== this.WEBHOOK_SECRET) {
                console.warn(`[CourseWebhook] Tentativa não autorizada. Header recebido: ${authHeader}`);
                return res.status(401).json({ error: "Unauthorized / Invalid Secret" });
            }

            // 2. Extrair dados brutos
            const { buyer_name, buyer_email, buyer_phone, payment_date } = req.body;

            if (!buyer_name || !buyer_email) {
                return res.status(400).json({ error: "Campos obrigatórios: buyer_name, buyer_email" });
            }

            // Função para limpar prefixos literais como "Nome: John"
            const cleanString = (str: string, prefixToRemove: string) => {
                if (!str) return "";
                if (str.toLowerCase().startsWith(prefixToRemove.toLowerCase())) {
                    return str.slice(prefixToRemove.length).trim();
                }
                return str.trim();
            };

            const rawName = String(buyer_name);
            const rawEmail = String(buyer_email);
            const rawPhone = buyer_phone ? String(buyer_phone) : "";
            const rawDate = payment_date ? String(payment_date) : "";

            const cleanName = cleanString(rawName, "Nome:");
            const cleanEmail = cleanString(rawEmail, "e-mail:").toLowerCase(); // Pega "E-mail: " tb por ser lowercase
            
            // Clean specific chars like hyphens and colons just in case "E-mail: john@doe.com" -> " john@doe.com"
            let finalEmail = cleanEmail.replace(/^E-mail:\s*/i, '').replace(/^Email:\s*/i, '').trim();
            let finalName = cleanName.replace(/^Nome:\s*/i, '').trim();
            let finalPhone = cleanString(cleanString(rawPhone, "Telefone:"), "Celular:").replace(/^Telefone:\s*/i, '').trim();

            const cleanDate = cleanString(rawDate, "Dia da compra").replace(/^Dia da compra:\s*/i, '').trim();
            let finalDateStr = null;
            if (cleanDate) {
                // Se o formato da data já for reconhecido pelo Javascript (ISO, YYYY-MM-DD, etc)
                // Caso a plataforma mande DD/MM/YYYY será preciso um parser específico, mas o Date tenta ler
                const parsedDate = new Date(cleanDate);
                if (!isNaN(parsedDate.getTime())) {
                    finalDateStr = parsedDate.toISOString();
                }
            }

            console.log(`[CourseWebhook] Processando aluno: ${finalName} (${finalEmail}) | Data: ${finalDateStr || 'Agora'}`);

            if (!finalEmail || !finalEmail.includes("@")) {
                 return res.status(400).json({ error: "E-mail inválido após limpeza: " + finalEmail });
            }

            // 3. Garantir que o usuário exista no Auth (Criar ou Recuperar)
            let userId: string | null = null;
            const generatedPassword = crypto.randomBytes(6).toString("hex");

            // Tenta criar
            const { data: authData, error: authError } = await supabase.auth.admin.createUser({
                email: finalEmail,
                password: generatedPassword,
                email_confirm: true,
            });

            if (authError) {
                // Se já existe, buscamos o ID
                if (authError.message.includes("already registered") || authError.message.includes("already exists")) {
                    console.log(`[CourseWebhook] Usuário ${finalEmail} já existe. Recuperando ID...`);
                    const { data: listData } = await supabase.auth.admin.listUsers();
                    const existingUser = (listData?.users as any[])?.find(u => u.email === finalEmail);
                    
                    if (existingUser) {
                        userId = existingUser.id;
                        // Opcional: Atualizar a senha para a nova gerada ou manter a antiga
                        await supabase.auth.admin.updateUserById(userId, { password: generatedPassword });
                    } else {
                        console.error("[CourseWebhook] Erro crítico: Usuário existe mas não foi encontrado na listagem.");
                        return res.status(500).json({ error: "Erro ao localizar usuário existente." });
                    }
                } else {
                    console.error("[CourseWebhook] Erro no createUser:", authError);
                    return res.status(500).json({ error: "Falha ao criar usuário na base Auth." });
                }
            } else {
                userId = authData.user?.id || null;
            }

            if (!userId) {
                return res.status(500).json({ error: "Não foi possível determinar o ID do usuário." });
            }

            // 4. Inserir/Atualizar Role de Aluno White Label (UPSERT)
            const { error: roleError } = await supabase
                .from("user_roles")
                .upsert({
                    user_id: userId,
                    role: 'aluno_white_label',
                    user_name: finalName || finalEmail.split('@')[0], // Garante que não seja null
                    phone: finalPhone,
                    created_at: finalDateStr || new Date().toISOString(),
                    last_status_change_at: new Date().toISOString()
                }, { onConflict: 'user_id' });

            if (roleError) {
                console.error("[CourseWebhook] Erro no upsert da role:", roleError);
                return res.status(500).json({ error: "Falha ao associar a role do usuário." });
            }

            // 5. Criar/Atualizar assinatura FREE (UPSERT)
            await supabase
                .from("subscriptions")
                .upsert({
                    user_id: userId,
                    tier: 'free',
                    status: 'active',
                    updated_at: new Date().toISOString()
                }, { onConflict: 'user_id' });

            // 6. Enviar E-mail com Acesso
            try {
                await EmailService.sendCourseStudentWelcomeEmail(finalEmail, finalName || finalEmail.split('@')[0], generatedPassword);
            } catch (emailErr) {
                console.error("[CourseWebhook] Erro ao enviar e-mail de boas-vindas:", emailErr);
            }

            logSystemEvent("info", `Acesso Aluno Vip processado pelo Webhook do Curso: ${finalEmail}`);

            return res.json({
                success: true,
                message: "Aluno Vip processado com sucesso!"
            });

        } catch (error: any) {
            console.error("[CourseWebhook] Fatal Error Processing Purchase:", error);
            res.status(500).json({ error: "Erro interno fatal no processamento do webhook do curso." });
        }
    }
}
