import { Request, Response, NextFunction } from "express";

/**
 * Middleware para validar o mm-callback-token
 * Usado para autenticar requisições vindo de bots/ferramentas externas
 */
export const authenticateMMCallback = (req: Request, res: Response, next: NextFunction) => {
    const callbackToken = req.headers['x-mm-callback-token'];
    // Em produção, este token deve estar em uma variável de ambiente
    const EXPECTED_TOKEN = process.env.MM_CALLBACK_TOKEN || "mm-secret-callback-token-2024";

    if (!callbackToken || callbackToken !== EXPECTED_TOKEN) {
        console.warn(`[Auth] Tentativa de acesso callback não autorizado. Token: ${callbackToken}`);
        return res.status(401).json({ error: "Não autorizado" });
    }

    next();
};
