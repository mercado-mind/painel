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
   * Atualiza uma tarefa (status, descrição, campos customizados, etc)
   */
  async updateTask(req: AuthenticatedRequest, res: Response) {
    try {
      const user = req.user;
      const { id } = req.params;
      const updates = req.body;

      if (!user) return res.status(401).json({ error: "Unauthorized" });

      // Removendo campos que não devem ser alterados pelo PATCH genérico
      delete updates.id;
      delete updates.created_at;
      delete updates.aluno_id;
      delete updates.client_id;

      const { data, error } = await supabase
        .from('tarefas_white_label')
        .update(updates)
        .eq('id', id)
        .or(`client_id.eq.${user.id},aluno_id.eq.${user.id}`)
        .select()
        .single();

      if (error) {
        if (error.code === 'PGRST116') {
          return res.status(404).json({ error: "Tarefa não encontrada ou sem permissão para editar." });
        }
        throw error;
      };

      return res.json(data);
    } catch (error: any) {
      console.error("[WhiteLabelTasksController] Erro ao atualizar tarefa:", error);
      return res.status(500).json({ error: error.message || "Erro ao atualizar tarefa" });
    }
  }

  /**
   * DELETE /api/white-label-tasks/:id
   * Exclui uma tarefa
   */
  async deleteTask(req: AuthenticatedRequest, res: Response) {
    try {
      const user = req.user;
      const { id } = req.params;

      if (!user) return res.status(401).json({ error: "Unauthorized" });

      // 1. Buscar a tarefa antes de deletar para pegar os anexos
      const { data: task, error: fetchError } = await supabase
        .from('tarefas_white_label')
        .select('*')
        .eq('id', id)
        .eq('client_id', user.id)
        .single();

      if (fetchError || !task) {
        return res.status(404).json({ error: "Tarefa não encontrada ou sem permissão para excluir." });
      }

      // 2. Coletar todos os URLs de arquivos dos custom_fields
      const filesToDelete: string[] = [];
      if (task.custom_fields) {
        Object.values(task.custom_fields).forEach((value: any) => {
          const vals = Array.isArray(value) ? value : [value];
          vals.forEach(val => {
            if (typeof val === 'string' && val.includes('white-label-tasks')) {
              // Extrair o path do arquivo da URL (tudo após o nome do bucket)
              const parts = val.split('/white-label-tasks/');
              if (parts.length > 1) {
                filesToDelete.push(parts[1]);
              }
            }
          });
        });
      }

      // 3. Remover arquivos do Storage (se houver)
      if (filesToDelete.length > 0) {
        await supabase.storage
          .from('white-label-tasks')
          .remove(filesToDelete);
      }

      // 4. Deletar o registro da tarefa
      const { error: deleteError } = await supabase
        .from('tarefas_white_label')
        .delete()
        .eq('id', id);

      if (deleteError) throw deleteError;

      return res.json({ success: true });
    } catch (error: any) {
      console.error("[WhiteLabelTasksController] Erro ao excluir tarefa:", error);
      return res.status(500).json({ error: error.message || "Erro ao excluir tarefa" });
    }
  }

  /**
   * POST /api/white-label-tasks/upload
   * Processa o upload de um único arquivo para o bucket white-label-tasks
   */
  async uploadFile(req: AuthenticatedRequest, res: Response) {
    try {
      const user = req.user;
      if (!user) return res.status(401).json({ error: "Unauthorized" });

      const file = req.file;
      if (!file) {
        return res.status(400).json({ error: "Nenhum arquivo enviado." });
      }

      // Gerar caminho único
      const fileExt = file.originalname.split('.').pop();
      const fileName = `${Math.random().toString(36).substring(2)}-${Date.now()}.${fileExt}`;
      const filePath = `tasks/${fileName}`;

      const { error } = await supabase.storage
        .from('white-label-tasks')
        .upload(filePath, file.buffer, {
          contentType: file.mimetype,
          upsert: false
        });

      if (error) throw error;

      // Retornamos a URL interna (proxy) para ocultar o ID do Supabase
      const internalUrl = `/api/white-label-tasks/assets/${filePath}`;

      return res.json({ 
        message: "Arquivo enviado com sucesso.", 
        url: internalUrl 
      });
    } catch (error: any) {
      console.error("[WhiteLabelTasksController] Erro no upload:", error);
      return res.status(500).json({ error: error.message || "Erro ao processar upload do arquivo" });
    }
  }
}
