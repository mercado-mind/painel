import { supabase } from "../config/supabase";
import axios from "axios";

export class MLTokenService {

    /**
     * Busca um token válido para o usuário.
     * Se o token estiver expirado, tenta renovar automaticamente.
     */
    static async getValidAccessToken(userId: string, targetOwnerId?: string) {
        // 1. Verificar permissão de acesso
        // Se targetOwnerId for fornecido, verificamos se o userId tem permissão sobre ele
        // Se NÃO for fornecido, assumimos que estamos buscando uma conta ONDE owner_id = userId

        let query = supabase
            .from('ml_tokens')
            .select('*');

        if (targetOwnerId) {
            // Verificar se o usuário logado tem permissão para acessar essa conta
            if (userId !== targetOwnerId) {
                // Por enquanto apenas loga aviso, mas permite (assume que controller validou role de Admin)
                console.warn(`Aviso: Usuário ${userId} acessando conta de ${targetOwnerId}`);
            }
            query = query.eq('owner_id', targetOwnerId);
        } else {
            query = query.eq('owner_id', userId);
        }

        // Pegar a primeira conta (ou melhorar para suportar múltiplas contas ML por usuário)
        const { data: accounts, error } = await query.limit(1);

        if (error) throw new Error(`Erro ao buscar conta ML: ${error.message}`);
        if (!accounts || accounts.length === 0) throw new Error("Nenhuma conta do Mercado Livre vinculada encontrada.");

        const account = accounts[0];

        // 2. Verificar validade do token
        const expiresAt = new Date(account.expires_at).getTime();
        const now = new Date().getTime();

        // Margem de segurança de 5 minutos
        const isExpired = now >= (expiresAt - 5 * 60 * 1000);

        if (isExpired) {
            console.log(`🔄 Token expirado. Renovando...`);
            const newAccessToken = await this.refreshAccessToken(account);
            return {
                accessToken: newAccessToken,
                mlUserId: account.ml_user_id
            };
        }

        // 3. Token válido, decriptar via RPC e retornar
        try {
            const accessToken = await this.decryptRemote(account.access_token);

            if (!accessToken) {
                throw new Error("Falha ao decriptar token (resultado vazio). Verifique a chave de encriptação.");
            }

            return {
                accessToken: accessToken,
                mlUserId: account.ml_user_id
            };
        } catch (e: any) {
            console.error("Erro ao decriptar token:", e.message);
            throw new Error(`Falha ao decriptar token de acesso: ${e.message}`);
        }
    }

    /**
     * Renova o token junto ao Mercado Livre e atualiza no banco
     */
    private static async refreshAccessToken(account: any) {
        try {
            // Usar RPC para decriptar
            const refreshToken = await this.decryptRemote(account.refresh_token);

            if (!refreshToken) {
                throw new Error("Falha ao decriptar refresh_token (resultado vazio).");
            }

            const response = await axios.post('https://api.mercadolibre.com/oauth/token', {
                grant_type: 'refresh_token',
                client_id: process.env.ML_CLIENT_ID,
                client_secret: process.env.ML_CLIENT_SECRET,
                refresh_token: refreshToken
            }, {
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
            });

            const data = response.data;
            const newAccessToken = data.access_token;
            const newRefreshToken = data.refresh_token;
            const expiresIn = data.expires_in;

            // Calcular nova data de expiração
            const newExpiresAt = new Date(new Date().getTime() + expiresIn * 1000);

            // Encriptar novos tokens via RPC
            const encryptedAccess = await this.encryptRemote(newAccessToken);
            const encryptedRefresh = await this.encryptRemote(newRefreshToken);

            // Atualizar no banco
            const { error } = await supabase
                .from('ml_tokens')
                .update({
                    access_token: encryptedAccess,
                    refresh_token: encryptedRefresh,
                    expires_at: newExpiresAt.toISOString(),
                    updated_at: new Date().toISOString()
                })
                .eq('id', account.id);

            if (error) {
                console.error("Erro ao salvar novos tokens:", error);
            }

            return newAccessToken;

        } catch (error: any) {
            console.error("Erro ao renovar token ML:", error.response?.data || error.message);
            throw new Error("Falha ao renovar token do Mercado Livre. Conecte sua conta novamente.");
        }
    }

    // Helpers para usar criptografia do banco (pgcrypto)
    private static async decryptRemote(encrypted: string): Promise<string> {
        if (!encrypted) return '';
        const { data, error } = await supabase.rpc('decrypt_token', {
            encrypted_token: encrypted,
            encryption_key: process.env.ML_TOKEN_ENCRYPTION_KEY
        });
        if (error) throw new Error(`Erro RPC decrypt: ${error.message}`);
        return data as string;
    }

    private static async encryptRemote(text: string): Promise<string> {
        if (!text) return '';
        const { data, error } = await supabase.rpc('encrypt_token', {
            token: text,
            encryption_key: process.env.ML_TOKEN_ENCRYPTION_KEY
        });
        if (error) throw new Error(`Erro RPC encrypt: ${error.message}`);
        return data as string;
    }
}
