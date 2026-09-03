import { apiGet } from "@/lib/api";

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
    acos?: number;
    organic_units_amount?: number;
    tacos?: number;
}

export interface MLCampaign {
    id: string;
    name: string;
    status: string;
    budget: number;
    roas_target?: number;
    strategy?: 'PROFITABILITY' | 'INCREASE' | 'VISIBILITY' | string;
    automatic_budget?: boolean;
    metrics: MLAdsMetrics;
}

export interface MLDailyMetric {
    date: string;
    clicks: number;
    prints: number;
    cost: number;
    total_amount: number;
}

export interface MLMetricsWarning {
    code: 'BILLING_PARTIAL' | 'ORDERS_UNAVAILABLE' | 'ADS_METRICS_UNAVAILABLE';
    scope: 'billing' | 'orders' | 'advertising';
    message: string;
    fallback_used: string;
    requested_items?: number;
    covered_items?: number;
}

export interface MLAd {
    id: string;
    ad_group_id: string;
    item_id: string;
    ad_group_external_id: string;
    campaign_id: string;
    title: string;
    status: string;
    thumbnail: string;
    permalink: string;
    domain_id?: string;
    date_created?: string;
    tags?: string[];
    metrics: MLAdsMetrics & {
        organic_units_amount: number;
        organic_units_quantity: number;
        acos?: number;
        tacos?: number;
        sov?: number;
    };
}

export interface MLCommerceSummary {
    revenue: number;
    orders: number;
    units: number;
    visits: number;
    conversion_rate: number;
    cancelled_orders: number;
    cancelled_revenue: number;
    sale_fees: number;
    shipping_costs: number;
    ads_cost: number;
    marketplace_costs: number;
    net_receivable: number;
}

export interface MLMetricsData {
    summary: MLAdsMetrics;
    campaigns: MLCampaign[];
    daily_data: MLDailyMetric[];
    commerce_summary?: MLCommerceSummary;
    partial?: boolean;
    warnings?: MLMetricsWarning[];
    missing_dates?: string[];
}

export interface ABCReport {
    period_start: string;
    period_end: string;
    total_revenue: number;
    analyzed_items: number;
    rows: Array<{
        curve: 'A' | 'B' | 'C'; ranking: number; item_id: string; title: string;
        revenue: number; revenue_share: number; cumulative_share: number; orders: number; units: number;
    }>;
}

export const getMLMetrics = async (dateFrom: string, dateTo: string, ownerId?: string): Promise<MLMetricsData> => {
    const params = new URLSearchParams({ date_from: dateFrom, date_to: dateTo });
    if (ownerId) params.set('owner_id', ownerId);
    return apiGet(`/api/ml/metrics?${params.toString()}`);
};

export const getMLCampaigns = async (dateFrom: string, dateTo: string, ownerId: string): Promise<MLCampaign[]> => {
    const params = new URLSearchParams({ date_from: dateFrom, date_to: dateTo, owner_id: ownerId });
    return apiGet(`/api/ml/metrics/campaigns?${params.toString()}`);
};

export const getABCReport = async (dateFrom: string, dateTo: string, ownerId: string): Promise<ABCReport> => {
    const params = new URLSearchParams({ date_from: dateFrom, date_to: dateTo, owner_id: ownerId });
    return apiGet(`/api/ml/metrics/abc-export?${params.toString()}`);
};

export const getMLAdsMetrics = async (dateFrom: string, dateTo: string, ownerId: string, campaignId?: string): Promise<MLAd[]> => {
    const params = new URLSearchParams({
        date_from: dateFrom,
        date_to: dateTo,
        owner_id: ownerId
    });

    if (campaignId) {
        params.append("campaign_id", campaignId);
    }

    const response = await apiGet(`/api/ml/metrics/ads?${params.toString()}`);
    return response;
};
