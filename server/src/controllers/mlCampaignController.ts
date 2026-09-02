import axios from 'axios';
import { Response } from 'express';
import { AuthenticatedRequest } from '../middlewares/authMiddleware';
import { MLGateway } from '../ml/gateway/mlGateway';
import { MLTokenService } from '../services/mlTokenService';

const BASE_URL = 'https://api.mercadolibre.com';
const STRATEGIES = new Set(['profitability', 'increase', 'visibility']);
const STATUSES = new Set(['active', 'paused']);

export class MLCampaignController {
    private assertEmployee(req: AuthenticatedRequest) {
        if (req.user?.role !== 'funcionario') {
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
            const payload = this.campaignPayload(req.body, true);
            const response = await MLGateway.execute({ bucket: 'global', work: decision => axios.post(
                `${BASE_URL}/marketplace/advertising/${ctx.siteId}/advertisers/${ctx.advertiserId}/product_ads/campaigns`,
                payload, { headers: this.headers(ctx.accessToken), __gateway: decision } as any,
            ) });
            return res.status(201).json(response.data);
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
            return res.json(response.data);
        } catch (error: any) { return this.fail(res, error); }
    }

    async addAdGroups(req: AuthenticatedRequest, res: Response) {
        try {
            const ctx = await this.context(req);
            const adGroups = this.adGroups(req.body?.ad_groups);
            const response = await MLGateway.execute({ bucket: 'global', work: decision => axios.put(
                `${BASE_URL}/marketplace/advertising/${ctx.siteId}/advertisers/${ctx.advertiserId}/product_ads/ad_groups`,
                { ad_groups: adGroups, status: 'active', campaign_id: Number(req.params.campaignId) },
                { headers: this.headers(ctx.accessToken), __gateway: decision } as any,
            ) });
            return res.json(response.data);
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
            return res.json(response.data || {});
        } catch (error: any) { return this.fail(res, error); }
    }

    private adGroups(value: unknown): number[] {
        const ids = Array.isArray(value) ? value.map(Number).filter(id => Number.isInteger(id) && id > 0) : [];
        if (!ids.length) throw Object.assign(new Error('Informe ao menos um ad_group_id válido.'), { status: 400 });
        return [...new Set(ids)];
    }

    private fail(res: Response, error: any) {
        const status = error?.status || error?.response?.status || 500;
        const message = error?.response?.data?.message || error?.response?.data?.error || error?.message || 'Falha na campanha.';
        console.error('[MLCampaign]', status, message);
        return res.status(status).json({ error: message });
    }
}
