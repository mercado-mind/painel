import axios from "axios";

export interface MLAdsMetrics {
    clicks: number;
    prints: number;
    cost: number;
    cpc: number;
    ctr: number;
    total_amount: number;
    direct_amount: number;
    indirect_amount: number;
    units_quantity: number;
    roas: number;
    cvr: number;
}

export interface MLCampaign {
    id: string;
    name: string;
    status: string;
    budget: number;
    metrics: MLAdsMetrics;
}

export interface MLAd {
    item_id: string;
    title: string;
    status: string;
    thumbnail: string;
    permalink: string;
    metrics: MLAdsMetrics & {
        organic_units_amount: number;
        organic_units_quantity: number;
    };
}

export interface MLDailyMetric {
    date: string;
    clicks: number;
    prints: number;
    cost: number;
    total_amount: number;
}

export interface MLMetricsData {
    summary: MLAdsMetrics;
    campaigns: MLCampaign[];
    daily_data: MLDailyMetric[];
}

export class MLMetricsService {
    private static BASE_URL = "https://api.mercadolibre.com";

    static async getMetrics(accessToken: string, mlUserId: string, dateFrom: string, dateTo: string): Promise<MLMetricsData> {
        console.log(`[MLMetricsService] Fetching metrics from ${dateFrom} to ${dateTo}`);
        try {
            // 1. Get Advertiser Info (including site_id)
            const advertiser = await this.getAdvertiserInfo(accessToken);
            if (!advertiser) {
                throw new Error("Advertiser not found");
            }

            const { advertiser_id, site_id } = advertiser;
            const siteIdLower = site_id.toLowerCase();

            // 2. Get Campaigns & Summary for the period
            // We use the search endpoint which SHOULD return metrics for the period if date_from/date_to are provided
            const campaignsData = await this.getCampaignsData(accessToken, siteIdLower, advertiser_id, dateFrom, dateTo);

            // 3. Get Daily Data for Charts
            const dailyData = await this.getDailyData(accessToken, siteIdLower, advertiser_id, dateFrom, dateTo);

            // 4. Filter Active Campaigns
            const activeCampaigns = (campaignsData.results || []).filter((c: any) => c.status === 'active');

            console.log(`[MLMetricsService] Found ${activeCampaigns.length} active campaigns`);

            return {
                summary: campaignsData.metrics_summary || this.getEmptyMetrics(),
                campaigns: activeCampaigns,
                daily_data: dailyData
            };

        } catch (error: any) {
            console.error("Error in getMetrics:", error.response?.data || error.message);
            return {
                summary: this.getEmptyMetrics(),
                campaigns: [],
                daily_data: []
            };
        }
    }

    static async getAdsMetricsExtended(accessToken: string, dateFrom: string, dateTo: string, campaignId?: string): Promise<MLAd[]> {
        const advertiser = await this.getAdvertiserInfo(accessToken);
        if (!advertiser) return [];
        const siteIdLower = advertiser.site_id.toLowerCase();
        return this.getAdsMetrics(accessToken, siteIdLower, advertiser.advertiser_id, dateFrom, dateTo, campaignId);
    }

    static async getAdsMetrics(accessToken: string, siteId: string, advertiserId: string, dateFrom: string, dateTo: string, campaignId?: string): Promise<MLAd[]> {
        const metrics = "clicks,prints,ctr,cost,cpc,acos,organic_units_quantity,organic_units_amount,organic_items_quantity,direct_items_quantity,indirect_items_quantity,advertising_items_quantity,cvr,roas,sov,direct_units_quantity,indirect_units_quantity,units_quantity,direct_amount,indirect_amount,total_amount";
        const url = `${this.BASE_URL}/advertising/${siteId}/advertisers/${advertiserId}/product_ads/ads/search`;

        console.log(`[MLMetricsService] Reliable fetch for ads: ${url} (Campaign ID filter will be manual)`);

        let allAds: any[] = [];
        let offset = 0;
        const limit = 100;
        let hasMore = true;

        try {
            while (hasMore && allAds.length < 1000) { // Segurança para não entrar em loop infinito
                const response = await axios.get(url, {
                    headers: {
                        'Authorization': `Bearer ${accessToken}`,
                        'api-version': '2',
                        'Accept': 'application/json'
                    },
                    params: {
                        limit: limit,
                        offset: offset,
                        date_from: dateFrom,
                        date_to: dateTo,
                        metrics: metrics,
                        // Removidos filtros rígidos da API pois o ML frequentemente falha ao aplicá-los ou omite dados
                        // status: 'active',
                        // campaign_ids: campaignId 
                    }
                });

                const results = response.data.results || [];
                allAds = [...allAds, ...results];

                if (results.length < limit) {
                    hasMore = false;
                } else {
                    offset += limit;
                }
            }

            console.log(`[MLMetricsService] Total ads fetched from API: ${allAds.length}`);

            // FILTRAGEM MANUAL (CONFIÁVEL)
            let filteredAds = allAds;

            // 1. Filtrar por Campanha se solicitado
            if (campaignId) {
                const targetCampaignId = campaignId.toString();
                filteredAds = filteredAds.filter((ad: any) => ad.campaign_id?.toString() === targetCampaignId);
            }

            // 2. Filtrar apenas pelos ATIVOS
            filteredAds = filteredAds.filter((ad: any) => ad.status === 'active');

            console.log(`[MLMetricsService] Final list: ${filteredAds.length} active ads for campaign ${campaignId}`);

            return filteredAds;
        } catch (error: any) {
            console.error("Error in getAdsMetrics details:", error.response?.data || error.message);
            return [];
        }
    }

    private static async getAdvertiserInfo(accessToken: string): Promise<{ advertiser_id: string, site_id: string } | null> {
        try {
            const url = `${this.BASE_URL}/advertising/advertisers?product_id=PADS`;
            const response = await axios.get(url, {
                headers: {
                    'Authorization': `Bearer ${accessToken}`,
                    'api-version': '2'
                }
            });

            if (response.data && response.data.advertisers && response.data.advertisers.length > 0) {
                const adv = response.data.advertisers[0];
                return {
                    advertiser_id: adv.advertiser_id.toString(),
                    site_id: adv.site_id || "MLB"
                };
            }
            return null;
        } catch (error) {
            console.error("Error fetching advertiser info:", error);
            return null;
        }
    }

    private static async getCampaignsData(accessToken: string, siteId: string, advertiserId: string, dateFrom: string, dateTo: string) {
        const metrics = "clicks,prints,ctr,cost,cpc,acos,organic_units_quantity,organic_units_amount,organic_items_quantity,direct_items_quantity,indirect_items_quantity,advertising_items_quantity,cvr,roas,sov,direct_units_quantity,indirect_units_quantity,units_quantity,direct_amount,indirect_amount,total_amount";
        const url = `${this.BASE_URL}/advertising/${siteId}/advertisers/${advertiserId}/product_ads/campaigns/search`;

        console.log(`[MLMetricsService] Requesting campaigns search: ${url} for ${dateFrom} - ${dateTo}`);

        const response = await axios.get(url, {
            headers: {
                'Authorization': `Bearer ${accessToken}`,
                'api-version': '2',
                'Accept': 'application/json'
            },
            params: {
                limit: 50,
                offset: 0,
                date_from: dateFrom,
                date_to: dateTo,
                metrics: metrics,
                metrics_summary: true,
                status: 'active'
            }
        });

        return response.data;
    }

    private static async getDailyData(accessToken: string, siteId: string, advertiserId: string, dateFrom: string, dateTo: string) {
        const metrics = "clicks,prints,ctr,cost,cpc,acos,organic_units_quantity,organic_units_amount,organic_items_quantity,direct_items_quantity,indirect_items_quantity,advertising_items_quantity,cvr,roas,sov,direct_units_quantity,indirect_units_quantity,units_quantity,direct_amount,indirect_amount,total_amount";
        const url = `${this.BASE_URL}/advertising/${siteId}/advertisers/${advertiserId}/product_ads/campaigns/search`;

        const response = await axios.get(url, {
            headers: {
                'Authorization': `Bearer ${accessToken}`,
                'api-version': '2',
                'Accept': 'application/json'
            },
            params: {
                limit: 50,
                offset: 0,
                date_from: dateFrom,
                date_to: dateTo,
                metrics: metrics,
                aggregation_type: 'DAILY'
            }
        });

        return response.data.results || [];
    }

    private static getEmptyMetrics(): MLAdsMetrics {
        return {
            clicks: 0,
            prints: 0,
            cost: 0,
            cpc: 0,
            ctr: 0,
            total_amount: 0,
            direct_amount: 0,
            indirect_amount: 0,
            units_quantity: 0,
            roas: 0,
            cvr: 0
        };
    }
}
