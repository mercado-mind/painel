import { Response } from "express";
import { AuthenticatedRequest } from "../middlewares/authMiddleware";
import { ClickUpService } from "../services/clickupService";
import { supabase } from "../config/supabase";

const SUPPORT_LIST_ID = "901326380551";
const SUPPORT_RESPONSIBLE_ID = 106047005;

export class SupportController {
    /**
     * POST /api/support/tickets
     * Abre um novo ticket de suporte
     */
    async createTicket(req: AuthenticatedRequest, res: Response) {
        try {
            const { title, description } = req.body;
            const files = (req.files as any) || [];
            const userId = req.user?.id;

            if (!userId) {
                return res.status(401).json({ error: "Usuário não autenticado" });
            }

            if (!title) {
                return res.status(400).json({ error: "Título é obrigatório" });
            }

            // 1. Criar tarefa no ClickUp
            const userEmail = req.user?.email || "Email não identificado";
            const taskPayload = {
                name: `TICKET - ${title}`,
                description: `E-mail do Cliente: ${userEmail}\n\nDescrição:\n${description || ""}`,
                assignees: [SUPPORT_RESPONSIBLE_ID],
                // status: "to do" - default do clickup
            };

            const result = await ClickUpService.createTask(SUPPORT_LIST_ID, taskPayload, files);
            const task = result.task;

            // 2. Salvar no banco de dados
            const { error: dbError } = await supabase
                .from("support_tickets")
                .insert({
                    user_id: userId,
                    task_id: task.id,
                    title: title,
                    description: description,
                    status: task.status?.status || "open",
                    clickup_url: task.url
                });

            if (dbError) {
                console.error("[SupportController] Erro ao salvar ticket no banco:", dbError);
                // Mesmo com erro no banco, a tarefa foi criada no ClickUp.
                // Poderíamos tentar reverter ou apenas avisar.
            }

            return res.json({
                success: true,
                ticket: {
                    id: task.id,
                    title,
                    status: task.status?.status,
                    url: task.url
                }
            });

        } catch (error: any) {
            console.error("[SupportController] Erro ao criar ticket:", error);
            return res.status(500).json({ error: error.message || "Erro ao criar ticket de suporte" });
        }
    }

    /**
     * GET /api/support/tickets
     * Lista tickets do usuário logado
     */
    async getTickets(req: AuthenticatedRequest, res: Response) {
        try {
            const userId = req.user?.id;

            if (!userId) {
                return res.status(401).json({ error: "Usuário não autenticado" });
            }

            const { data: tickets, error } = await supabase
                .from("support_tickets")
                .select("*")
                .eq("user_id", userId)
                .order("created_at", { ascending: false });

            if (error) {
                throw error;
            }

            // Opcional: Atualizar status de cada ticket consultando ClickUp?
            // Para não pesar, podemos fazer isso sob demanda ou apenas confiar no banco
            // Mas o usuário pediu "sempre que consultar verificar qual status que esta"
            
            // Vamos buscar os status atuais no ClickUp para os tickets que não estão "closed" ou "concluído"
            const updatedTickets = await Promise.all(tickets.map(async (ticket) => {
                // Se o status for algo que indique conclusão, não precisamos consultar
                const statusLower = ticket.status.toLowerCase();
                const isFinished = statusLower === "closed" || 
                                  statusLower === "concluído" || 
                                  statusLower === "concluido" || 
                                  statusLower === "complete" || 
                                  statusLower === "solicitações";
                
                if (isFinished) {
                    return ticket;
                }

                try {
                    const clickupTask = await ClickUpService.getTask(ticket.task_id);
                    if (clickupTask && clickupTask.status && clickupTask.status.status !== ticket.status) {
                        // Atualizar no banco em background
                        supabase
                            .from("support_tickets")
                            .update({ status: clickupTask.status.status })
                            .eq("id", ticket.id)
                            .then();
                        
                        return { ...ticket, status: clickupTask.status.status };
                    }
                } catch (e) {
                    console.warn(`[SupportController] Erro ao atualizar status do ticket ${ticket.task_id}`);
                }
                return ticket;
            }));

            return res.json({ tickets: updatedTickets });

        } catch (error: any) {
            console.error("[SupportController] Erro ao listar tickets:", error);
            return res.status(500).json({ error: error.message || "Erro ao buscar tickets" });
        }
    }
}
