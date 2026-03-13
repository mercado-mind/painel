import { Response } from 'express';
import { AuthenticatedRequest } from '../middlewares/authMiddleware';
import { supabase } from '../config/supabase';

export class AnnouncementController {
    // GET /api/announcements
    async getAnnouncements(req: AuthenticatedRequest, res: Response) {
        try {
            const { data: announcements, error } = await supabase
                .from('system_announcements')
                .select('*')
                .order('created_at', { ascending: false });

            if (error) throw error;

            return res.json({ announcements: announcements || [] });
        } catch (error: any) {
            console.error("Error fetching announcements:", error);
            return res.status(500).json({ error: error.message || "Internal server error" });
        }
    }

    // POST /api/announcements
    async createAnnouncement(req: AuthenticatedRequest, res: Response) {
        try {
            const user = req.user;
            if (!user) return res.status(401).json({ error: 'Unauthorized' });

            // Check if user is admin or funcionario
            const { data: roleData } = await supabase
                .from('user_roles')
                .select('role')
                .eq('user_id', user.id)
                .single();

            if (!roleData || !['admin', 'funcionario'].includes(roleData.role)) {
                return res.status(403).json({ error: 'Forbidden: Only admins and employees can create announcements' });
            }

            const { title, message, target_role, exclude_saas, expires_at } = req.body;

            if (!title || !message) {
                return res.status(400).json({ error: 'Title and message are required' });
            }

            const { data, error } = await supabase
                .from('system_announcements')
                .insert({
                    title,
                    message,
                    target_role: target_role || 'all',
                    exclude_saas: !!exclude_saas,
                    created_by: user.id,
                    is_active: true,
                    expires_at: expires_at || null
                })
                .select()
                .single();

            if (error) throw error;

            return res.json({ success: true, announcement: data });
        } catch (error: any) {
            console.error("Error creating announcement:", error);
            return res.status(500).json({ error: error.message || "Internal server error" });
        }
    }

    // DELETE /api/announcements/:id
    async deleteAnnouncement(req: AuthenticatedRequest, res: Response) {
        try {
            const user = req.user;
            if (!user) return res.status(401).json({ error: 'Unauthorized' });

            // Only admin can delete
            const { data: roleData } = await supabase
                .from('user_roles')
                .select('role')
                .eq('user_id', user.id)
                .single();

            if (!roleData || roleData.role !== 'admin') {
                return res.status(403).json({ error: 'Forbidden: Only admins can delete announcements' });
            }

            const { id } = req.params;

            const { error } = await supabase
                .from('system_announcements')
                .delete()
                .eq('id', id);

            if (error) throw error;

            return res.json({ success: true });
        } catch (error: any) {
            console.error("Error deleting announcement:", error);
            return res.status(500).json({ error: error.message || "Internal server error" });
        }
    }
}
