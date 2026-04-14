import { Request, Response } from "express";
import { AuthenticatedRequest } from "../middlewares/authMiddleware";
import { supabase } from "../config/supabase";

export class WhiteLabelFormsController {
  /**
   * GET /api/white-label-forms
   * Retorna os forms para o aluno gestor ou para seus clientes
   */
  async getForms(req: AuthenticatedRequest, res: Response) {
    try {
      const user = req.user;
      if (!user) return res.status(401).json({ error: "Unauthorized" });

      // Verificamos o papel do usuário
      const { data: roleData } = await supabase
        .from('user_roles')
        .select('role, linked_owner_id')
        .eq('user_id', user.id)
        .single();

      let query = supabase.from('white_label_forms').select('*').order('created_at', { ascending: false });

      if (roleData?.role === 'aluno_white_label') {
        // Aluno vê seus próprios formulários
        query = query.eq('aluno_id', user.id);
      } else if (roleData?.role === 'cliente_white_label' && roleData.linked_owner_id) {
        // Cliente vê os formulários de seu gestor
        query = query.eq('aluno_id', roleData.linked_owner_id);
      } else if (roleData?.role === 'admin') {
          // Admin vê todos
      } else {
        return res.status(403).json({ error: "Access denied" });
      }

      const { data, error } = await query;
      if (error) throw error;
      return res.json(data || []);
    } catch (error: any) {
      console.error("[WhiteLabelFormsController] Erro ao buscar forms:", error);
      return res.status(500).json({ error: error.message || "Erro ao buscar forms" });
    }
  }

  /**
   * POST /api/white-label-forms
   * Cria um novo form (apenas por aluno gestor)
   */
  async createForm(req: AuthenticatedRequest, res: Response) {
    try {
      const user = req.user;
      if (!user) return res.status(401).json({ error: "Unauthorized" });

      const { title, description, fields } = req.body;
      if (!title) return res.status(400).json({ error: "Título é obrigatório" });

      const { data, error } = await supabase
        .from('white_label_forms')
        .insert({
          title,
          description,
          fields: fields || [],
          aluno_id: user.id
        })
        .select()
        .single();

      if (error) throw error;
      return res.json(data);
    } catch (error: any) {
      console.error("[WhiteLabelFormsController] Erro ao criar form:", error);
      return res.status(500).json({ error: error.message || "Erro ao criar form" });
    }
  }

  /**
   * DELETE /api/white-label-forms/:id
   * Exclui um form
   */
  async deleteForm(req: AuthenticatedRequest, res: Response) {
    try {
      const user = req.user;
      const { id } = req.params;
      if (!user) return res.status(401).json({ error: "Unauthorized" });

      const { error } = await supabase
        .from('white_label_forms')
        .delete()
        .eq('id', id)
        .eq('aluno_id', user.id);

      if (error) throw error;
      return res.json({ success: true });
    } catch (error: any) {
      console.error("[WhiteLabelFormsController] Erro ao deletar form:", error);
      return res.status(500).json({ error: error.message || "Erro ao deletar form" });
    }
  }

  async updateForm(req: AuthenticatedRequest, res: Response) {
    try {
      const user = req.user;
      const { id } = req.params;
      if (!user) return res.status(401).json({ error: "Unauthorized" });

      const { title, description, fields } = req.body;
      if (!title) return res.status(400).json({ error: "Título é obrigatório" });

      const { data, error } = await supabase
        .from('white_label_forms')
        .update({
          title,
          description,
          fields: fields || []
        })
        .eq('id', id)
        .eq('aluno_id', user.id) // Apenas o dono pode atualizar
        .select()
        .single();

      if (error) throw error;
      return res.json(data);
    } catch (error: any) {
      console.error("[WhiteLabelFormsController] Erro ao atualizar form:", error);
      return res.status(500).json({ error: error.message || "Erro ao atualizar form" });
    }
  }
}
