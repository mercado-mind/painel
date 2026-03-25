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

            // 3. Verificar se o usuário já existe
            const { data: users, error: listError } = await supabase.auth.admin.listUsers();
            if (listError) {
                console.error("[CourseWebhook] Erro ao listar usuários:", listError);
                return res.status(500).json({ error: "Erro na listagem de usuários do sistema" });
            }

            const existingUser = (users.users as any[]).find(u => u.email === finalEmail);

            if (existingUser) {
                console.log(`[CourseWebhook] Usuário ${finalEmail} já existe. Garantindo Role de Aluno...`);
                // Somente garante a role de aluno_white_label se não tiver.
                const { data: roleData } = await supabase.from("user_roles").select("role").eq("user_id", existingUser.id).maybeSingle();
                
                if (!roleData || roleData.role !== 'aluno_white_label') {
                    // Impede overwrite se for admin, mas de resto garante acesso vip.
                    if (roleData?.role !== 'admin' && roleData?.role !== 'funcionario') {
                        await supabase.from("user_roles").upsert({
                            user_id: existingUser.id,
                            role: 'aluno_white_label',
                            user_name: finalName,
                            phone: finalPhone,
                            created_at: finalDateStr || new Date().toISOString()
                        });
                        console.log(`[CourseWebhook] Fez upgrade/upsert na role para aluno_white_label (${finalEmail})`);
                    }
                }
                
                return res.json({ message: "Usuário já existe e possui permissões garantidas." });
            }

            // 4. Usuário Novo - Criar no Supabase Auth com senha randômica
            // Gera 12 caracteres hex (0-9, a-f) seguros
            const generatedPassword = crypto.randomBytes(6).toString("hex");

            const { data: authData, error: authError } = await supabase.auth.admin.createUser({
                email: finalEmail,
                password: generatedPassword,
                email_confirm: true, // Já vem confirmado do checkout da plataforma
            });

            if (authError || !authData.user) {
                console.error("[CourseWebhook] Erro criando usuário no Auth Supabase:", authError);
                return res.status(500).json({ error: "Falha ao criar usuário na base de dados Auth." });
            }

            const userId = authData.user.id;

            // 5. Inserir Role de Aluno White Label
            const { error: roleError } = await supabase
                .from("user_roles")
                .insert({
                    user_id: userId,
                    role: 'aluno_white_label',
                    user_name: finalName,
                    phone: finalPhone,
                    created_at: finalDateStr || new Date().toISOString()
                });

            if (roleError) {
                console.error("[CourseWebhook] Erro criando role:", roleError);
                return res.status(500).json({ error: "Falha ao associar a role do usuário após criar o auth." });
            }

            // 6. Criar assinatura FREE (Padrão para liberar o acesso inicial ao sistema antes de comprar assinaturas)
            await supabase
                .from("subscriptions")
                .insert({
                    user_id: userId,
                    tier: 'free',
                    status: 'active'
                });

            // 7. Enviar E-mail com Acesso
            await EmailService.sendCourseStudentWelcomeEmail(finalEmail, finalName, generatedPassword);

            logSystemEvent("info", `Acesso Aluno Vip gerado e E-mail enviado pelo Webhook do Curso: ${finalEmail}`);

            return res.json({
                success: true,
                message: "Aluno Vip cadastrado com sucesso. E-mail de credenciais disparado!"
            });

        } catch (error: any) {
            console.error("[CourseWebhook] Fatal Error Processing Purchase:", error);
            res.status(500).json({ error: "Erro interno fatal no processamento do webhook do curso." });
        }
    }
}
