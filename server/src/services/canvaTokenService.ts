import { supabase } from "../config/supabase";
import { encrypt, decrypt } from "../utils/crypto";
import axios from "axios";

export class CanvaTokenService {
    private static GLOBAL_ID = 'primary';

    /**
     * Retorna um token de acesso válido para o sistema.
     * Realiza a atualização automática se estiver expirado ou prestes a expirar.
     */
    async getGlobalAccessToken(): Promise<string | null> {
        try {
            const { data: tokenData, error } = await supabase
                .from('canva_global_tokens')
                .select('*')
                .eq('id', CanvaTokenService.GLOBAL_ID)
                .maybeSingle();

            if (error || !tokenData) return null;

            const expiresAt = new Date(tokenData.expires_at);
            const now = new Date();

            // Se expira em menos de 5 minutos, renova agora
            if (expiresAt.getTime() - now.getTime() < 5 * 60 * 1000) {
                console.log("[CanvaTokenService] Token global expirando. Renovando...");
                return await this.refreshGlobalToken(tokenData.refresh_token);
            }

            return decrypt(tokenData.access_token);
        } catch (error) {
            console.error("[CanvaTokenService] Erro ao obter token global:", error);
            return null;
        }
    }

    /**
     * Renova o token global usando o refresh_token.
     */
    async refreshGlobalToken(encryptedRefreshToken: string): Promise<string | null> {
        try {
            const refreshToken = decrypt(encryptedRefreshToken);
            const clientId = process.env.CANVA_CLIENT_ID;
            const clientSecret = process.env.CANVA_SECRET_ID;

            if (!clientId || !clientSecret) throw new Error("Credenciais Canva ausentes (.env)");

            const authHeader = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
            const params = new URLSearchParams();
            params.append('grant_type', 'refresh_token');
            params.append('refresh_token', refreshToken);

            const response = await axios.post('https://api.canva.com/rest/v1/oauth/token', params.toString(), {
                headers: {
                    'Content-Type': 'application/x-www-form-urlencoded',
                    'Authorization': `Basic ${authHeader}`
                }
            });

            const { access_token, refresh_token, expires_in } = response.data;
            const expiresAt = new Date(Date.now() + expires_in * 1000);

            // Atualiza no banco
            await supabase
                .from('canva_global_tokens')
                .update({
                    access_token: encrypt(access_token),
                    refresh_token: encrypt(refresh_token),
                    expires_at: expiresAt.toISOString(),
                    updated_at: new Date().toISOString()
                })
                .eq('id', CanvaTokenService.GLOBAL_ID);

            return access_token;
        } catch (error: any) {
            console.error("[CanvaTokenService] Erro ao renovar token global:", error.response?.data || error.message);
            return null;
        }
    }
}
