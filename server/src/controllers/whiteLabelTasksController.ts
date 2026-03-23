import { Request, Response } from "express";
import { AuthenticatedRequest } from "../middlewares/authMiddleware";
import { supabase } from "../config/supabase";

export class WhiteLabelTasksController {
  /**
   * GET /api/white-label-tasks
   * Busca tarefas vinculadas ao usuário autenticado (como cliente ou como aluno gestor)
   */
  async getTasks(req: AuthenticatedRequest, res: Response) {
    try {
      const user = req.user;
      if (!user) return res.status(401).json({ error: "Unauthorized" });

      // Verificamos o papel do usuário
      const { data: roleData } = await supabase
        .from('user_roles')
        .select('role')
        .eq('user_id', user.id)
        .single();

      let query = supabase.from('tarefas_white_label').select('*').order('created_at', { ascending: false });

      if (roleData?.role === 'aluno_white_label') {
        // Aluno vê as tarefas onde ele é o gestor
        query = query.eq('aluno_id', user.id);
      } else {
        // Cliente vê apenas as suas próprias tarefas
        query = query.eq('client_id', user.id);
      }

      const { data, error } = await query;

      if (error) throw error;

      return res.json(data || []);
    } catch (error: any) {
      console.error("[WhiteLabelTasksController] Erro ao buscar tarefas:", error);
      return res.status(500).json({ error: error.message || "Erro ao buscar tarefas" });
    }
  }

  /**
   * POST /api/white-label-tasks
   * Cria uma nova tarefa para um cliente white label
   */
  async createTask(req: AuthenticatedRequest, res: Response) {
    try {
      const user = req.user;
      if (!user) return res.status(401).json({ error: "Unauthorized" });

      const { title, description, priority, due_date, custom_fields } = req.body;

      if (!title) {
        return res.status(400).json({ error: "Título é obrigatório" });
      }

      // 1. Verificar o papel do criador e quem é o gestor responsável
      const { data: roleData } = await supabase
        .from('user_roles')
        .select('role, linked_owner_id')
        .eq('user_id', user.id)
        .single();

      if (!roleData || roleData.role !== 'cliente_white_label' || !roleData.linked_owner_id) {
        return res.status(403).json({ error: "Apenas clientes White Label com gestor vinculado podem criar tarefas internas." });
      }

      // 2. Criar a tarefa
      const { data, error } = await supabase
        .from('tarefas_white_label')
        .insert({
          title,
          description,
          priority: priority || 'media',
          status: 'pendente',
          client_id: user.id,
          aluno_id: roleData.linked_owner_id,
          due_date: due_date || null,
          custom_fields: custom_fields || {}
        })
        .select()
        .single();

      if (error) throw error;

      return res.status(201).json(data);
    } catch (error: any) {
      console.error("[WhiteLabelTasksController] Erro ao criar tarefa:", error);
      return res.status(500).json({ error: error.message || "Erro ao criar tarefa" });
    }
  }

  /**
   * PATCH /api/white-label-tasks/:id
   * Atualiza o status de uma tarefa
   */
  async updateTaskStatus(req: AuthenticatedRequest, res: Response) {
    try {
      const user = req.user;
      const { id } = req.params;
      const { status } = req.body;

      if (!user) return res.status(401).json({ error: "Unauthorized" });

      const { data, error } = await supabase
        .from('tarefas_white_label')
        .update({ status })
        .eq('id', id)
        // Segurança: apenas o cliente criador ou o aluno responsável podem dar update
        .or(`client_id.eq.${user.id},aluno_id.eq.${user.id}`)
        .select()
        .single();

      if (error) throw error;

      return res.json(data);
    } catch (error: any) {
      console.error("[WhiteLabelTasksController] Erro ao atualizar tarefa:", error);
      return res.status(500).json({ error: error.message || "Erro ao atualizar tarefa" });
    }
  }
}
