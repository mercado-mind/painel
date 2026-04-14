import { Response } from "express";
import { LicenseService } from "../services/licenseService";

export class LicenseController {
    /**
     * Retorna o status das licenças do usuário logado
     */
    async getStatus(req: any, res: Response) {
        try {
            const userId = req.user.id;
            const status = await LicenseService.getUserLicenses(userId);
            res.json(status);
        } catch (error: any) {
            res.status(500).json({ error: error.message });
        }
    }

    /**
     * Inicia o processo de checkout para licenças
     */
    async createCheckout(req: any, res: Response) {
        try {
            const userId = req.user.id;
            const checkoutData = await LicenseService.createCheckout(userId, {
                ...req.body,
                remoteIp: req.ip
            });

            res.json(checkoutData);
        } catch (error: any) {
            console.error("[LicenseController] Erro no checkout de licenças:", error);
            res.status(500).json({ error: error.message });
        }
    }
}
