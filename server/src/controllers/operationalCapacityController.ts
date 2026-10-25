import { Response } from "express";
import { AuthenticatedRequest } from "../middlewares/authMiddleware";
import { CapacityTablesMissingError, OperationalCapacityService } from "../services/operationalCapacityService";

/** Quem alterou: e-mail do usuário autenticado (não há tabela de perfis). */
function userName(req: AuthenticatedRequest): string | null {
    return req.user?.email || null;
}

export class OperationalCapacityController {
    async dashboard(_req: AuthenticatedRequest, res: Response) {
        try {
            return res.json(await OperationalCapacityService.dashboard());
        } catch (error: any) {
            console.error("[OperationalCapacity] Erro no dashboard:", error?.message || error);
            return res.status(500).json({ error: "Erro ao calcular a capacidade" });
        }
    }

    async settings(_req: AuthenticatedRequest, res: Response) {
        try {
            return res.json(await OperationalCapacityService.settings());
        } catch (error: any) {
            console.error("[OperationalCapacity] Erro ao carregar configurações:", error?.message || error);
            return res.status(500).json({ error: "Erro ao carregar as configurações" });
        }
    }

    async saveSettings(req: AuthenticatedRequest, res: Response) {
        try {
            return res.json(await OperationalCapacityService.saveSettings(req.body || {}, { id: req.user!.id, name: userName(req) }));
        } catch (error: any) {
            if (error instanceof CapacityTablesMissingError) return res.status(409).json({ error: error.message });
            console.error("[OperationalCapacity] Erro ao salvar configurações:", error?.message || error);
            return res.status(500).json({ error: "Erro ao salvar as configurações" });
        }
    }
}
