import { supabase } from "../config/supabase";

export type MLSyncStageKey = "queue" | "discovery" | "details" | "prices" | "database" | "cleanup" | "health";
export type MLSyncStepStatus = "pending" | "running" | "completed" | "partial" | "failed";

export interface MLSyncStage {
    key: MLSyncStageKey;
    label: string;
    status: MLSyncStepStatus;
    detail?: string;
}

export const INITIAL_SYNC_STAGES: MLSyncStage[] = [
    { key: "queue", label: "Preparando sincronização", status: "pending" },
    { key: "discovery", label: "Buscando anúncios no Mercado Livre", status: "pending" },
    { key: "details", label: "Processando anúncios em lotes", status: "pending" },
    { key: "prices", label: "Consultando preços promocionais", status: "pending" },
    { key: "database", label: "Salvando anúncios no painel", status: "pending" },
    { key: "cleanup", label: "Verificando anúncios removidos", status: "pending" },
    { key: "health", label: "Enfileirando análise de qualidade", status: "pending" },
];

export class MLSyncProgressService {
    static async updateStage(jobId: string | undefined, key: MLSyncStageKey, status: MLSyncStepStatus, detail?: string) {
        if (!jobId) return;
        const { data, error } = await supabase.from("ml_sync_jobs").select("stages").eq("id", jobId).single();
        if (error) throw error;
        const stages = ((data?.stages || INITIAL_SYNC_STAGES) as MLSyncStage[]).map(stage =>
            stage.key === key ? { ...stage, status, ...(detail ? { detail } : {}) } : stage
        );
        const { error: updateError } = await supabase.from("ml_sync_jobs").update({
            stages,
            stage: key,
            updated_at: new Date().toISOString(),
        } as any).eq("id", jobId);
        if (updateError) throw updateError;
    }

    static async update(jobId: string | undefined, values: Record<string, unknown>) {
        if (!jobId) return;
        const { error } = await supabase.from("ml_sync_jobs").update({
            ...values,
            updated_at: new Date().toISOString(),
        } as any).eq("id", jobId);
        if (error) throw error;
    }

    static async addError(jobId: string | undefined, stage: MLSyncStageKey, message: string) {
        if (!jobId) return;
        const { data } = await supabase.from("ml_sync_jobs").select("errors").eq("id", jobId).single();
        const errors = Array.isArray(data?.errors) ? data.errors : [];
        await this.update(jobId, { errors: [...errors, { stage, message, at: new Date().toISOString() }] });
    }
}
