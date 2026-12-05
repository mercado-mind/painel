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
    refresh_fail_count?: number;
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

        // Conta desconectada: a linha existe (cadastro preservado), mas sem token.
        // Não tentamos renovar (evita crash em .includes de null) e sinalizamos
        // de forma distinguível para o chamador abortar de forma limpa.
        if (!account.access_token || !account.refresh_token) {
            throw new Error("ML_ACCOUNT_DISCONNECTED");
        }

        // 2. Verificar validade do token
        const expiresAt = new Date(account.expires_at).getTime();
        const now = new Date().getTime();

        // Margem de segurança de 5 minutos
        const isExpired = now >= (expiresAt - 5 * 60 * 1000);

        if (isExpired) {
            // Se já falhou 3 vezes, não tentamos renovar automaticamente
            if ((account.refresh_fail_count || 0) >= 3) {
                throw new Error("Integração Mercado Livre desconectada por excesso de falhas. Por favor, reconecte sua conta.");
            }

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

    // Mapa para evitar múltiplas renovações simultâneas no MESMO processo
    private static refreshPromises = new Map<string, Promise<string>>();

    private static isPermanentOAuthFailure(error: any): boolean {
        const status = error?.response?.status;
        const code = error?.response?.data?.error;

        return (status === 400 || status === 401) && (
            code === 'invalid_grant' ||
            code === 'invalid_client' ||
            code === 'unauthorized_client'
        );
    }

    /**
     * Renova o token junto ao Mercado Livre e atualiza no banco
     * Implementa um bloqueio local E distribuído (Redis) para evitar múltiplas renovações
     */
    private static async refreshAccessToken(account: MLTokenAccount): Promise<string> {
        // 1. Bloqueio em Nível de Processo (Local)
        const existingPromise = this.refreshPromises.get(account.id);
        if (existingPromise) {
            console.log(`[MLTokenService] ⌛ Aguardando renovação local em curso para ${account.id}...`);
            return existingPromise;
        }

        const refreshPromise = (async () => {
            const { redis } = await import("../config/redis");
            const lockKey = `lock:refresh_token:${account.id}`;
            
            try {
                // 2. Bloqueio em Nível de Cluster (Distribuído via Redis)
                // Tenta adquirir um lock de 15 segundos
                const acquired = await redis.set(lockKey, 'locked', 'EX', 15, 'NX');
                
                if (!acquired) {
                    console.log(`[MLTokenService] 🔒 Lock distribuído ativo para ${account.id}. Aguardando processo externo...`);
                    // Espera 2 segundos e tenta buscar do banco novamente (o outro worker já deve ter atualizado)
                    await new Promise(resolve => setTimeout(resolve, 2000));
                    
                    // Rekindling: buscar do banco o que foi renovado pelo outro worker
                    const { data: freshAccounts } = await supabase
                        .from('ml_tokens')
                        .select('access_token, ml_user_id')
                        .eq('id', account.id)
                        .limit(1);

                    const freshAccount = Array.isArray(freshAccounts) ? freshAccounts[0] : null;
                    if (freshAccount) {
                        try {
                           return decrypt(freshAccount.access_token);
                        } catch (e) {
                           return await this.decryptRemote(freshAccount.access_token);
                        }
                    }
                    throw new Error("Não foi possível recuperar o token renovado por outro worker.");
                }

                if ((account.refresh_fail_count || 0) >= 3) {
                    console.warn(`[MLTokenService] 🛑 Abortando renovação para ${account.id}: limite de falhas atingido.`);
                    throw new Error("Integração Mercado Livre desconectada. Por favor, reconecte sua conta.");
                }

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

                // 3. Payload como URLSearchParams (Garantia de x-www-form-urlencoded real)
                const params = new URLSearchParams();
                params.append('grant_type', 'refresh_token');
                params.append('client_id', process.env.ML_CLIENT_ID || '');
                params.append('client_secret', process.env.ML_CLIENT_SECRET || '');
                params.append('refresh_token', refreshToken);

                const response = await axios.post('https://api.mercadolibre.com/oauth/token', params.toString(), {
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

                // 4. SUCESSO: Atualizamos o banco com o novo token e RESETAMOS o contador de falhas
                await supabase
                    .from('ml_tokens')
                    .update({ 
                        access_token: encryptedAccess,
                        refresh_token: encryptedRefresh,
                        expires_at: newExpiresAt.toISOString(),
                        updated_at: new Date().toISOString(),
                        refresh_fail_count: 0 // Resetamos em caso de sucesso
                    })
                    .eq('id', account.id);

                return newAccessToken;
            } catch (error: unknown) {
                const axiosError = error as any;
                const errorDetail = axiosError.response?.data || axiosError.message;
                console.error("Erro ao renovar token ML:", errorDetail);

                if (!this.isPermanentOAuthFailure(axiosError)) {
                    console.warn("[MLTokenService] Falha temporaria/infra no refresh. Nao incrementando refresh_fail_count.");
                    throw error;
                }
                
                // 5. TRATAMENTO DE FALHA E RETENTATIVAS
                const { data: currentAccounts } = await supabase
                    .from('ml_tokens')
                    .select('refresh_fail_count')
                    .eq('id', account.id)
                    .limit(1);

                const currentAccount = Array.isArray(currentAccounts) ? currentAccounts[0] : null;
                const currentCount = currentAccount?.refresh_fail_count || 0;
                const nextCount = Math.min(3, currentCount + 1);

                // Se já bateu 3, não faz nada (o alerta já deve estar na tela)
                if (currentCount >= 3) {
                     throw new Error("Integração Mercado Livre desconectada. Por favor, reconecte sua conta.");
                }

                await supabase
                    .from('ml_tokens')
                    .update({ 
                        refresh_fail_count: nextCount 
                    })
                    .eq('id', account.id);

                if (nextCount >= 3) {
                    logSystemEvent('error', `Integração ML (${account.ml_user_id}) atingiu o limite de 3 falhas de refresh. Requer reconexão manual.`, {
                        owner_id: account.owner_id,
                        reason: errorDetail
                    });
                    throw new Error("Sua conexão com o Mercado Livre expirou. Por favor, reconecte sua conta.");
                }

                throw error;
            } finally {
                // Remove o lock e a promessa local após concluir
                await redis.del(lockKey).catch(() => {});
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
