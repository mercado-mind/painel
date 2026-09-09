import { supabase } from "../config/supabase";
import { ClickUpService } from "./clickupService";

export const ASSIGNMENT_KEYS = ["ad_parent", "ad_image", "ad_creation", "general", "market_research"] as const;
export type AssignmentKey = typeof ASSIGNMENT_KEYS[number];

const DEFAULTS: Record<AssignmentKey, string[]> = {
    ad_parent: ["106048501", "106049124"],
    ad_image: ["106048501", "106049124"],
    ad_creation: ["106049124"],
    general: ["106049124"],
    market_research: ["106049124"],
};

let cachedAssignments: { expiresAt: number; value: Record<AssignmentKey, string[]> } | null = null;

export class ClickUpAssignmentSettingsService {
    static async getAssignments(): Promise<Record<AssignmentKey, string[]>> {
        if (cachedAssignments && cachedAssignments.expiresAt > Date.now()) return cachedAssignments.value;
        const { data, error } = await supabase
            .from("clickup_task_assignment_settings")
            .select("setting_key, assignee_ids");
        if (error) throw error;
        const value = { ...DEFAULTS };
        for (const row of data || []) {
            if (ASSIGNMENT_KEYS.includes(row.setting_key as AssignmentKey)) {
                value[row.setting_key as AssignmentKey] = (row.assignee_ids || []).map(String);
            }
        }
        cachedAssignments = { value, expiresAt: Date.now() + 5 * 60_000 };
        return value;
    }

    static async getConfiguration() {
        const [assignments, members] = await Promise.all([
            this.getAssignments(),
            ClickUpService.getWorkspaceMembers(),
        ]);
        return { assignments, members };
    }

    static async save(assignments: Partial<Record<AssignmentKey, string[]>>, updatedBy: string) {
        const members = await ClickUpService.getWorkspaceMembers();
        const validMemberIds = new Set(members.map((member: any) => String(member.id)));
        const rows = ASSIGNMENT_KEYS.map((settingKey) => {
            const ids = [...new Set((assignments[settingKey] || []).map(String))];
            if (!ids.length) throw new Error(`Selecione pelo menos um responsável para ${settingKey}`);
            if (ids.some((id) => !validMemberIds.has(id))) throw new Error(`Responsável inválido em ${settingKey}`);
            return { setting_key: settingKey, assignee_ids: ids, updated_by: updatedBy, updated_at: new Date().toISOString() };
        });
        const { error } = await supabase
            .from("clickup_task_assignment_settings")
            .upsert(rows, { onConflict: "setting_key" });
        if (error) throw error;
        cachedAssignments = null;
        return this.getConfiguration();
    }

    static asNumbers(assignments: Record<AssignmentKey, string[]>, key: AssignmentKey): number[] {
        return assignments[key].map(Number).filter(Number.isFinite);
    }
}
