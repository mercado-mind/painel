import { supabase } from "../config/supabase";
import axios from "axios";
import { encrypt, decrypt } from "../utils/crypto";
import { logSystemEvent } from "../utils/logger";

interface MLTokenAccount {
    id: string;
    owner_id: string;
    ml_user_id: string;
    access_token: string;
    refresh_token: string;
    expires_at: string;
}

export class MLTokenService {

    /**
     * Busca um token válido para o usuário.
     * Se o token estiver expirado, tenta renovar automaticamente.
     */
    static async getValidAccessToken(userId: string, targetOwnerId?: string) {
        // 1. Procurar a conta no banco de dados
        let query = supabase
            .from('ml_tokens')
            .select('*');

        if (targetOwnerId) {
            // Tentar buscar por id (chave primária) ou owner_id
            query = query.or(`id.eq.${targetOwnerId},owner_id.eq.${targetOwnerId}`);
        } else {
            // Tentar buscar por userId como fallback
            query = query.eq('owner_id', userId);
        }

        const { data: accounts, error } = await query
            .order('updated_at', { ascending: false })
            .limit(1);

        if (error) throw new Error(`Erro ao buscar conta ML: ${error.message}`);
        if (!accounts || accounts.length === 0) throw new Error("Nenhuma conta do Mercado Livre vinculada encontrada.");

        const account = accounts[0] as MLTokenAccount;

        // 2. Verificar validade do token
        const expiresAt = new Date(account.expires_at).getTime();
        const now = new Date().getTime();

        // Margem de segurança de 5 minutos
        const isExpired = now >= (expiresAt - 5 * 60 * 1000);

        if (isExpired) {
            console.log(`🔄 Token expirado para ${account.owner_id}. Renovando...`);
            const newAccessToken = await this.refreshAccessToken(account);
            return {
                accessToken: newAccessToken,
                mlUserId: account.ml_user_id
            };
        }

        // 3. Token válido, decriptar e retornar
        try {
            let accessToken: string;

            // Tentar decriptar localmente primeiro (formato novo: iv:hex)
            if (account.access_token.includes(':')) {
                try {
                    accessToken = decrypt(account.access_token);
                } catch (e) {
                    console.warn("Falha na decriptação local, tentando via RPC...");
                    accessToken = await this.decryptRemote(account.access_token);
                }
            } else {
                // Formato antigo, deve ser via RPC
                accessToken = await this.decryptRemote(account.access_token);
            }

            if (!accessToken) {
                throw new Error("Falha ao decriptar token (resultado vazio).");
            }

            return {
                accessToken: accessToken,
                mlUserId: account.ml_user_id
            };
        } catch (e: unknown) {
            const msg = e instanceof Error ? e.message : "Erro desconhecido";
            console.error("Erro ao decriptar token:", msg);
            throw new Error(`Falha ao decriptar token de acesso: ${msg}`);
        }
    }

    // Mapa para evitar múltiplas renovações simultâneas do mesmo token
    private static refreshPromises = new Map<string, Promise<string>>();

    /**
     * Renova o token junto ao Mercado Livre e atualiza no banco
     * Implementa um bloqueio para evitar múltiplas renovações simultâneas
     */
    private static async refreshAccessToken(account: MLTokenAccount): Promise<string> {
        // Se já existe uma renovação em curso para esta conta, retorna a promessa existente
        const existingPromise = this.refreshPromises.get(account.id);
        if (existingPromise) {
            console.log(`[MLTokenService] ⌛ Aguardando renovação em curso para ${account.id}...`);
            return existingPromise;
        }

        const refreshPromise = (async () => {
            try {
                console.log(`[MLTokenService] 🔄 Renovando token para ${account.id}...`);
                let refreshToken: string;

                if (account.refresh_token.includes(':')) {
                    try {
                        refreshToken = decrypt(account.refresh_token);
                    } catch (e) {
                        refreshToken = await this.decryptRemote(account.refresh_token);
                    }
                } else {
                    refreshToken = await this.decryptRemote(account.refresh_token);
                }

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

                // Encriptar novos tokens
                const encryptedAccess = encrypt(newAccessToken);
                const encryptedRefresh = encrypt(newRefreshToken);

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
            } catch (error: unknown) {
                const axiosError = error as any;
                const errorDetail = axiosError.response?.data || axiosError.message;
                console.error("Erro ao renovar token ML:", errorDetail);
                
                // LOG CRÍTICO
                logSystemEvent('error', `Falha na renovação automática de token ML para conta ${account.ml_user_id}`, {
                    owner_id: account.owner_id,
                    error: errorDetail
                });

                throw new Error("Falha ao renovar token do Mercado Livre. Conecte sua conta novamente.");
            } finally {
                // Remove do mapa após concluir (sucesso ou erro)
                this.refreshPromises.delete(account.id);
            }
        })();

        this.refreshPromises.set(account.id, refreshPromise);
        return refreshPromise;
    }

    private static async decryptRemote(encrypted: string): Promise<string> {
        if (!encrypted) return '';
        const { data, error } = await supabase.rpc('decrypt_token', {
            encrypted_token: encrypted,
            encryption_key: process.env.ML_TOKEN_ENCRYPTION_KEY
        });
        if (error) throw new Error(`Erro RPC decrypt: ${error.message}`);
        return data as string;
    }
}
