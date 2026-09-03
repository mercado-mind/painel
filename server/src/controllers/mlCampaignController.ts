import axios from 'axios';
import { Response } from 'express';
import { AuthenticatedRequest } from '../middlewares/authMiddleware';
import { MLGateway } from '../ml/gateway/mlGateway';
import { MLTokenService } from '../services/mlTokenService';
import { supabase } from '../config/supabase';
import { invalidateSingleFlightPrefix } from '../utils/distributedSingleFlight';

const BASE_URL = 'https://api.mercadolibre.com';
const STRATEGIES = new Set(['profitability', 'increase', 'visibility']);
const STATUSES = new Set(['active', 'paused']);

export class MLCampaignController {
    private async invalidateMetrics(ownerId: string) {
        if (!ownerId) return;
        try {
            await Promise.all([
                invalidateSingleFlightPrefix(`ml-metrics:campaigns:${ownerId}:`),
                invalidateSingleFlightPrefix(`ml-metrics:ads:${ownerId}:`),
            ]);
        } catch (error: any) {
            console.error('[MLCampaign] Falha ao invalidar cache:', error?.message || error);
        }
    }
    private assertEmployee(req: AuthenticatedRequest) {
        if (!['funcionario', 'admin'].includes(String(req.user?.role || ''))) {
            throw Object.assign(new Error('Ações de campanha disponíveis somente para funcionários.'), { status: 403 });
        }
    }

    private async context(req: AuthenticatedRequest) {
        this.assertEmployee(req);
        const ownerId = String(req.body?.owner_id || req.query?.owner_id || '');
        if (!ownerId || ownerId === 'todos') {
            throw Object.assign(new Error('Selecione um cliente específico.'), { status: 400 });
        }
        const { accessToken } = await MLTokenService.getValidAccessToken(req.user!.id, ownerId);
        const advertiserResponse = await MLGateway.execute({ bucket: 'global', work: decision => axios.get(
            `${BASE_URL}/advertising/advertisers`, {
                headers: { Authorization: `Bearer ${accessToken}`, 'api-version': '2' },
                params: { product_id: 'PADS' },
                __gateway: decision,
            } as any,
        ) });
        const advertiser = advertiserResponse.data?.advertisers?.[0];
        if (!advertiser) throw Object.assign(new Error('A conta não possui Product Ads habilitado.'), { status: 404 });
        return {
            accessToken,
            siteId: String(advertiser.site_id || 'MLB').toUpperCase(),
            advertiserId: String(advertiser.advertiser_id),
        };
    }

    private headers(accessToken: string) {
        return { Authorization: `Bearer ${accessToken}`, 'api-version': '2', 'Content-Type': 'application/json' };
    }

    private campaignPayload(body: any, creating = false) {
        const payload: Record<string, unknown> = {};
        if (body.automatic_budget !== undefined) payload.automatic_budget = false;
        if (body.name !== undefined) payload.name = String(body.name).trim();
        if (body.status !== undefined) {
            const status = String(body.status).toLowerCase();
            if (!STATUSES.has(status)) throw Object.assign(new Error('Status de campanha inválido.'), { status: 400 });
            payload.status = status;
        }
        if (body.strategy !== undefined) {
            const strategy = String(body.strategy).toLowerCase();
            if (!STRATEGIES.has(strategy)) throw Object.assign(new Error('Estratégia de campanha inválida.'), { status: 400 });
            payload.strategy = strategy;
        }
        if (body.budget !== undefined) {
            const budget = Number(body.budget);
            if (!Number.isFinite(budget) || budget <= 0) throw Object.assign(new Error('Orçamento inválido.'), { status: 400 });
            payload.budget = budget;
        }
        if (body.roas_target !== undefined) {
            const roas = Number(body.roas_target);
            if (!Number.isFinite(roas) || roas < 1 || roas > 35) {
                throw Object.assign(new Error('ROAS objetivo deve estar entre 1x e 35x.'), { status: 400 });
            }
            payload.roas_target = roas;
        }
        if (creating) {
            payload.channel = 'marketplace';
            payload.automatic_budget = false;
            if (!payload.name || !payload.status || !payload.strategy || !payload.budget || !payload.roas_target) {
                throw Object.assign(new Error('Nome, status, orçamento, estratégia e ROAS objetivo são obrigatórios.'), { status: 400 });
            }
        } else if (!Object.keys(payload).length) {
            throw Object.assign(new Error('Informe ao menos uma alteração.'), { status: 400 });
        }
        return payload;
    }

    async create(req: AuthenticatedRequest, res: Response) {
        try {
            const ctx = await this.context(req);
            const itemIds = await this.validListingIds(String(req.body?.owner_id || ''), req.body?.item_ids);
            const adGroups = await this.resolveAdGroups(ctx, itemIds);
            const payload = this.campaignPayload(req.body, true);
            const response = await MLGateway.execute({ bucket: 'global', work: decision => axios.post(
                `${BASE_URL}/marketplace/advertising/${ctx.siteId}/advertisers/${ctx.advertiserId}/product_ads/campaigns`,
                payload, { headers: this.headers(ctx.accessToken), __gateway: decision } as any,
            ) });
            const campaignId = Number(response.data?.id);
            if (!Number.isInteger(campaignId)) throw Object.assign(new Error('O Mercado Livre não retornou o ID da campanha.'), { status: 502 });
            try {
                await this.putAdGroups(ctx, campaignId, adGroups, 'active');
                await this.invalidateMetrics(String(req.body?.owner_id || ''));
                return res.status(201).json({ ...response.data, linked_ad_groups: adGroups.length });
            } catch (linkError: any) {
                console.error('[MLCampaign] Campanha criada, mas falhou ao vincular anúncios:', linkError.message);
                await this.invalidateMetrics(String(req.body?.owner_id || ''));
                return res.status(207).json({
                    ...response.data,
                    linked_ad_groups: 0,
                    warning: 'A campanha foi criada, mas os anúncios não foram vinculados. Use Adicionar anúncios para tentar novamente.',
                });
            }
        } catch (error: any) { return this.fail(res, error); }
    }

    async update(req: AuthenticatedRequest, res: Response) {
        try {
            const ctx = await this.context(req);
            const payload = this.campaignPayload(req.body);
            const response = await MLGateway.execute({ bucket: 'global', work: decision => axios.put(
                `${BASE_URL}/marketplace/advertising/${ctx.siteId}/product_ads/campaigns/${encodeURIComponent(req.params.campaignId)}`,
                payload, { headers: this.headers(ctx.accessToken), __gateway: decision } as any,
            ) });
            await this.invalidateMetrics(String(req.body?.owner_id || ''));
            return res.json(response.data);
        } catch (error: any) { return this.fail(res, error); }
    }

    async addAdGroups(req: AuthenticatedRequest, res: Response) {
        try {
            const ctx = await this.context(req);
            const campaignId = this.campaignId(req.params.campaignId);
            const status = String(req.body?.status || 'active').toLowerCase();
            if (!STATUSES.has(status)) throw Object.assign(new Error('Status de anúncio inválido.'), { status: 400 });
            const adGroups = Array.isArray(req.body?.item_ids)
                ? await this.resolveAdGroups(ctx, await this.validListingIds(String(req.body?.owner_id || ''), req.body.item_ids))
                : this.adGroups(req.body?.ad_groups);
            const data = await this.putAdGroups(ctx, campaignId, adGroups, status as 'active' | 'paused');
            await this.invalidateMetrics(String(req.body?.owner_id || ''));
            return res.json(data);
        } catch (error: any) { return this.fail(res, error); }
    }

    async removeAdGroups(req: AuthenticatedRequest, res: Response) {
        try {
            const ctx = await this.context(req);
            const adGroups = this.adGroups(req.body?.ad_groups);
            const response = await MLGateway.execute({ bucket: 'global', work: decision => axios.delete(
                `${BASE_URL}/marketplace/advertising/${ctx.siteId}/product_ads/campaigns/${encodeURIComponent(req.params.campaignId)}/ad_groups`,
                { headers: this.headers(ctx.accessToken), data: { ad_groups: adGroups }, __gateway: decision } as any,
            ) });
            await this.invalidateMetrics(String(req.body?.owner_id || ''));
            return res.json(response.data || {});
        } catch (error: any) { return this.fail(res, error); }
    }

    private adGroups(value: unknown): number[] {
        const ids = Array.isArray(value) ? value.map(Number).filter(id => Number.isInteger(id) && id > 0) : [];
        if (!ids.length) throw Object.assign(new Error('Informe ao menos um ad_group_id válido.'), { status: 400 });
        return [...new Set(ids)];
    }

    private campaignId(value: unknown): number {
        const id = Number(value);
        if (!Number.isInteger(id) || id <= 0) throw Object.assign(new Error('ID da campanha inválido.'), { status: 400 });
        return id;
    }

    private async validListingIds(ownerId: string, value: unknown): Promise<string[]> {
        const requested = Array.isArray(value)
            ? [...new Set(value.map(String).map(id => id.trim()).filter(Boolean))]
            : [];
        if (!requested.length) throw Object.assign(new Error('Selecione ao menos um anúncio.'), { status: 400 });
        const { data, error } = await supabase.from('ml_listings')
            .select('item_id')
            .eq('owner_id', ownerId)
            .eq('status', 'active')
            .in('item_id', requested);
        if (error) throw error;
        const allowed = (data || []).map(row => String(row.item_id));
        if (allowed.length !== requested.length) {
            throw Object.assign(new Error('Um ou mais anúncios não estão ativos ou não pertencem à conta.'), { status: 400 });
        }
        return allowed;
    }

    private async resolveAdGroups(ctx: Awaited<ReturnType<MLCampaignController['context']>>, itemIds: string[]): Promise<number[]> {
        const ids: number[] = [];
        for (let index = 0; index < itemIds.length; index += 50) {
            const chunk = itemIds.slice(index, index + 50);
            const response = await MLGateway.execute({ bucket: 'global', work: decision => axios.get(
                `${BASE_URL}/marketplace/advertising/${ctx.siteId}/advertisers/${ctx.advertiserId}/product_ads/ad_groups/search`,
                {
                    headers: this.headers(ctx.accessToken),
                    params: { 'filters[item_ids]': chunk.join(','), limit: 50, offset: 0 },
                    __gateway: decision,
                } as any,
            ) });
            ids.push(...(response.data?.results || []).map((row: any) => Number(row.id))
                .filter((id: number) => Number.isInteger(id) && id > 0));
        }
        const unique = [...new Set(ids)];
        if (!unique.length) throw Object.assign(new Error('Nenhum dos anúncios selecionados está elegível para Product Ads.'), { status: 422 });
        return unique;
    }

    private async putAdGroups(
        ctx: Awaited<ReturnType<MLCampaignController['context']>>,
        campaignId: number,
        adGroups: number[],
        status: 'active' | 'paused',
    ) {
        const response = await MLGateway.execute({ bucket: 'global', work: decision => axios.put(
            `${BASE_URL}/marketplace/advertising/${ctx.siteId}/advertisers/${ctx.advertiserId}/product_ads/ad_groups`,
            { ad_groups: adGroups, status, campaign_id: campaignId },
            { headers: this.headers(ctx.accessToken), __gateway: decision } as any,
        ) });
        return response.data;
    }

    private fail(res: Response, error: any) {
        const providerStatus = error?.response?.status;
        const status = error?.status || providerStatus || 500;
        // Uma recusa do Mercado Livre não significa que a sessão do painel expirou.
        const responseStatus = error?.response && (providerStatus === 401 || providerStatus === 403) ? 424 : status;
        const providerMessage = error?.response?.data?.message || error?.response?.data?.error;
        const message = (status === 401 || status === 403) && error?.response
            ? 'A conta do Mercado Livre não autorizou a escrita em Publicidade. Confirme a permissão Publicidade de leitura e escrita no aplicativo e reconecte a conta.'
            : providerMessage || error?.message || 'Falha na campanha.';
        console.error('[MLCampaign]', status, message);
        return res.status(responseStatus).json({ error: message, provider_status: providerStatus || undefined });
    }
}
