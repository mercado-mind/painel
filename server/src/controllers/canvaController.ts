import { Request, Response } from "express";
import { supabase } from "../config/supabase";
import { encrypt } from "../utils/crypto";
import crypto from "crypto";
import axios from "axios";

// Cache em memória para evitar depender da tabela 'canva_auth_attempts' no banco
const authCache = new Map<string, { code_verifier: string; expires_at: number }>();

import { CanvaTokenService } from "../services/canvaTokenService";

export class CanvaController {
    
    /**
     * Exporta uma imagem gerada para o Canva.
     */
    async exportToCanva(req: Request, res: Response) {
        try {
            const { imageBase64, filename } = req.body;
            if (!imageBase64) throw new Error("A imagem é obrigatória.");

            const tokenService = new CanvaTokenService();
            const token = await tokenService.getGlobalAccessToken();

            if (!token) {
                return res.status(401).json({ error: "Canva não conectado. Por favor, conecte a conta global." });
            }

            // 1. Upload do Asset (Imagem do Produto)
            console.log("[Canva Export] Iniciando upload de asset...");
            
            // Remove o prefixo base64 se existir
            const base64Data = imageBase64.includes('base64,') 
                ? imageBase64.split('base64,')[1] 
                : imageBase64;
            
            const imageBuffer = Buffer.from(base64Data, 'base64');

            const assetResponse = await axios.post('https://api.canva.com/rest/v1/assets', imageBuffer, {
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/octet-stream', // Canva aceita streams
                    'Canva-Asset-Name': filename || `MM_Prod_${Date.now()}.png`
                }
            });

            const asset = assetResponse.data.asset;
            console.log(`[Canva Export] Imagem enviada com sucesso! ID: ${asset.id}`);

            return res.json({ 
                success: true, 
                assetId: asset.id,
                name: asset.name,
                message: "Imagem enviada para o Canva! Agora ela aparecerá na sua pasta de Uploads."
            });

        } catch (error: any) {
            const errorMsg = error.response?.data || error.message;
            console.error("[Canva Export] Erro Crítico:", errorMsg);
            res.status(500).json({ error: errorMsg });
        }
    }

    /**
     * Inicia a autorização da conta GLOBAL da Mercado Mind.
     * Salva o handshake (State/PKCE) em memória ram.
     */
    async initAuth(req: Request, res: Response) {
        try {
            const clientId = process.env.CANVA_CLIENT_ID;
            if (!clientId) throw new Error("CANVA_CLIENT_ID não configurado.");

            // Geração de PKCE e State
            const codeVerifier = crypto.randomBytes(96).toString("base64url");
            const codeChallenge = crypto.createHash("sha256").update(codeVerifier).digest("base64url");
            const state = crypto.randomBytes(32).toString("hex");

            // SALVAMOS NA MEMÓRIA (Expira em 10 minutos)
            authCache.set(state, { 
                code_verifier: codeVerifier, 
                expires_at: Date.now() + 10 * 60 * 1000 
            });

            // Configuração da URL de Redirecionamento
            const apiUrl = process.env.API_URL || 'https://ungnawn-georgette-nondeprecating.ngrok-free.dev';
            const redirectUri = `${apiUrl}/api/canva/callback`;
            
            // Scopes necessários
            const scopes = [
                "asset:read", "asset:write", "design:meta:read",
                "design:content:read", "design:content:write", "profile:read"
            ].join(" ");

            const authUrl = `https://www.canva.com/api/oauth/authorize?code_challenge=${codeChallenge}&code_challenge_method=s256&scope=${encodeURIComponent(scopes)}&response_type=code&client_id=${clientId}&state=${state}&redirect_uri=${encodeURIComponent(redirectUri)}`;

            console.log(`[Canva Auth Init] Iniciando autorização global. State: ${state} (Em memória)`);
            return res.json({ url: authUrl });
        } catch (error: any) {
            console.error("[Canva Auth Init] Erro:", error);
            res.status(500).json({ error: error.message });
        }
    }

    /**
     * Callback do OAuth2.
     * Recebe o 'code' e o 'state' do Canva.
     */
    async handleCallback(req: Request, res: Response) {
        const frontendUrl = process.env.FRONTEND_URL || "https://painel.mercadomind.com.br";
        try {
            const { code, state, error } = req.query;

            if (error) {
                console.error("[Canva OAuth Callback] Erro do Canva:", error);
                return res.redirect(`${frontendUrl}/obrigado?auth=canva_failed&error=${error}`);
            }

            if (!code || !state) {
                return res.redirect(`${frontendUrl}/obrigado?auth=canva_failed_params`);
            }

            // 1. Recuperar os dados de handshake da MEMÓRIA
            const cached = authCache.get(String(state));
            
            if (!cached || cached.expires_at < Date.now()) {
                console.error("[Canva OAuth Callback] Handshake não encontrado em memória ou expirado para o state:", state);
                return res.redirect(`${frontendUrl}/obrigado?auth=canva_invalid_state`);
            }

            // Remove do cache após encontrar (segurança)
            authCache.delete(String(state));

            // 2. Trocar Code por access/refresh Token
            const clientId = process.env.CANVA_CLIENT_ID;
            const clientSecret = process.env.CANVA_SECRET_ID;
            const authHeader = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
            const apiUrl = process.env.API_URL || 'https://ungnawn-georgette-nondeprecating.ngrok-free.dev';
            const redirectUri = `${apiUrl}/api/canva/callback`;

            const params = new URLSearchParams();
            params.append('grant_type', 'authorization_code');
            params.append('code', String(code));
            params.append('code_verifier', cached.code_verifier);
            params.append('redirect_uri', redirectUri);

            console.log("[Canva OAuth Callback] Trocando código por token...");
            const tokenResponse = await axios.post('https://api.canva.com/rest/v1/oauth/token', params.toString(), {
                headers: { 
                    'Content-Type': 'application/x-www-form-urlencoded', 
                    'Authorization': `Basic ${authHeader}` 
                }
            });

            const { access_token, refresh_token, expires_in, scope } = tokenResponse.data;
            const expiresAt = new Date(Date.now() + expires_in * 1000);

            // 3. Salvar tokens na tabela global
            console.log("[Canva OAuth Callback] Salvando tokens em canva_global_tokens...");
            const { error: upsertError } = await supabase.from('canva_global_tokens').upsert({
                id: 'primary',
                access_token: encrypt(access_token),
                refresh_token: encrypt(refresh_token),
                expires_at: expiresAt.toISOString(),
                scopes: scope ? scope.split(' ') : [],
                updated_at: new Date().toISOString()
            });

            if (upsertError) throw upsertError;

            console.log("[Canva OAuth Callback] INTEGRAÇÃO GLOBAL CONCLUÍDA!");
            return res.redirect(`${frontendUrl}/obrigado?auth=canva_success`);
        } catch (error: any) {
            console.error("[Canva OAuth Callback] Erro Crítico:", error.response?.data || error.message);
            return res.redirect(`${frontendUrl}/obrigado?auth=canva_error`);
        }
    }

    /**
     * Verifica o status da conexão global.
     */
    async getStatus(req: Request, res: Response) {
        try {
            const { data } = await supabase.from('canva_global_tokens').select('updated_at').eq('id', 'primary').maybeSingle();
            return res.json({ connected: !!data, updatedAt: data?.updated_at || null });
        } catch (error) {
            return res.json({ connected: false });
        }
    }
}
