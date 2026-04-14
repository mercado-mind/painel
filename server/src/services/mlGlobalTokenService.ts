import { supabase } from "../config/supabase";
import axios from "axios";
import { encrypt, decrypt } from "../utils/crypto";
import { logSystemEvent } from "../utils/logger";

interface MLGlobalToken {
    id: number;
    access_token: string;
    refresh_token: string;
    expires_at: string;
    user_ml_id?: string;
}

export class MLGlobalTokenService {

    /**
     * Busca o Token Global para a extensão Mindx.
     * Se estiver expirado, renova automaticamente.
     */
    static async getValidGlobalToken() {
        // 1. Buscar o registro único (ID=1)
        const { data: tokenRecord, error } = await supabase
            .from('ml_global_token')
            .select('*')
            .eq('id', 1)
            .single();

        if (error || !tokenRecord) {
            throw new Error(`Token Global não configurado: ${error?.message || 'registro ausente'}`);
        }

        const record = tokenRecord as MLGlobalToken;

        // 2. Verificar validade
        const expiresAt = new Date(record.expires_at).getTime();
        const now = new Date().getTime();

        // Margem de segurança: 10 minutos
        const isExpired = now >= (expiresAt - 10 * 60 * 1000);

        // Se estiver expirado ou for o valor inicial 'PENDENTE', renova
        if (isExpired || record.access_token === 'PENDENTE') {
            console.log(`[MLGlobalToken] 🔄 Token Global expirado ou pendente. Renovando...`);
            return await this.refreshGlobalToken(record);
        }

        // 3. Decriptar e retornar
        try {
            let accessToken: string;
            
            // SE JÁ ESTIVER EM TEXTO PURO (inserção manual), USA DIRETO
            if (record.access_token.startsWith('APP_USR-')) {
                accessToken = record.access_token;
                console.log("[MLGlobalToken] ℹ️ Usando access_token em texto puro (manual).");
            } 
            // Senão, tenta decriptar (formato novo local iv:hex ou formato antigo Supabase RPC)
            else if (record.access_token.includes(':')) {
                accessToken = decrypt(record.access_token);
            } else {
                accessToken = await this.decryptRemote(record.access_token);
            }

            return {
                accessToken,
                expiresAt: record.expires_at,
                mlUserId: record.user_ml_id
            };
        } catch (e) {
            console.error("[MLGlobalToken] Erro ao decriptar token global:", e);
            throw new Error("Falha ao decriptar token global de acesso.");
        }
    }

    private static refreshPromise: Promise<any> | null = null;

    /**
     * Renova o token global usando o refresh_token salvo
     */
    private static async refreshGlobalToken(record: MLGlobalToken) {
        // Bloqueio de concorrência
        if (this.refreshPromise) return this.refreshPromise;

        this.refreshPromise = (async () => {
            try {
                let refreshToken: string;

                // SE JÁ ESTIVER EM TEXTO PURO (inserção manual), USA DIRETO
                if (record.refresh_token.startsWith('TG-')) {
                    refreshToken = record.refresh_token;
                    console.log("[MLGlobalToken] ℹ️ Usando refresh_token em texto puro (manual).");
                } 
                // Senão, tenta decriptar
                else {
                    try {
                        if (record.refresh_token.includes(':')) {
                            refreshToken = decrypt(record.refresh_token);
                        } else {
                            refreshToken = await this.decryptRemote(record.refresh_token);
                        }
                    } catch (decErr) {
                        console.error("[MLGlobalToken] ❌ Falha crítica ao decriptar refresh_token. Verifique se a chave no .env ou os dados no banco estão corretos.", decErr);
                        throw new Error("Falha na decriptação do token. Verifique os dados no banco.");
                    }
                }

                if (!refreshToken || refreshToken === 'PENDENTE' || refreshToken === 'null') {
                    throw new Error("Refresh token global inválido ou pendente de configuração manual.");
                }

                console.log(`[MLGlobalToken] 🔄 Solicitando novo token à API do Mercado Livre...`);
                
                // Prioriza as credenciais específicas do Mindx para este token global
                const clientId = process.env.MINDX_ML_CLIENT_ID || process.env.ML_CLIENT_ID;
                const clientSecret = process.env.MINDX_ML_CLIENT_SECRET || process.env.ML_CLIENT_SECRET;

                const response = await axios.post('https://api.mercadolibre.com/oauth/token', {
                    grant_type: 'refresh_token',
                    client_id: clientId,
                    client_secret: clientSecret,
                    refresh_token: refreshToken
                }, {
                    headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
                });

                const data = response.data;
                const newAccessToken = data.access_token;
                const newRefreshToken = data.refresh_token;
                const expiresIn = data.expires_in;

                // Calcular expiração
                const newExpiresAt = new Date(Date.now() + expiresIn * 1000);

                // Encriptar
                const encryptedAccess = encrypt(newAccessToken);
                const encryptedRefresh = encrypt(newRefreshToken);

                // Salvar no banco
                const { error: updateError } = await supabase
                    .from('ml_global_token')
                    .update({
                        access_token: encryptedAccess,
                        refresh_token: encryptedRefresh,
                        expires_at: newExpiresAt.toISOString(),
                        last_refreshed_at: new Date().toISOString(),
                        user_ml_id: data.user_id?.toString()
                    })
                    .eq('id', 1);

                if (updateError) throw updateError;

                console.log(`[MLGlobalToken] ✅ Token Global renovado com sucesso.`);

                return {
                    accessToken: newAccessToken,
                    expiresAt: newExpiresAt.toISOString(),
                    mlUserId: data.user_id
                };

            } catch (error: any) {
                const apiError = error.response?.data || error.message;
                console.error("[MLGlobalToken] ❌ Falha na renovação do token global:", apiError);
                
                logSystemEvent('error', `Falha na renovação do Token Global Mindx`, { error: apiError });
                
                throw new Error(`Erro na API do Mercado Livre: ${JSON.stringify(apiError)}`);
            } finally {
                this.refreshPromise = null;
            }
        })();

        return this.refreshPromise;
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
