import axios from "axios";
import { MLGateway } from "../ml/gateway/mlGateway";
import { getObservabilityContext } from "../utils/observability";
import { MetricsBillingBatchResult, MetricsBillingBatchService } from "./metricsBillingBatchService";

class MetricsBillingIncompleteError extends Error {
    readonly code = 'ML_BILLING_INCOMPLETE';

    constructor(message: string, options?: { cause?: unknown }) {
        super(message);
        this.name = 'MetricsBillingIncompleteError';
        if (options?.cause !== undefined) (this as any).cause = options.cause;
    }
}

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
    id: string;
    item_id: string;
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
    warnings?: MLMetricsWarning[];
}

export interface MLMetricsData {
    summary: MLAdsMetrics;
    campaigns: MLCampaign[];
    daily_data: MLDailyMetric[];
    commerce_summary: MLCommerceSummary;
    partial: boolean;
    warnings: MLMetricsWarning[];
}

export class MLMetricsService {
    private static BASE_URL = "https://api.mercadolibre.com";

    private static async mlGet(url: string, config?: any): Promise<any> {
        return MLGateway.execute({ bucket: 'global', work: (decision) => axios.get(url, {
            ...config,
            __gateway: decision,
        }) });
    }

    static async getMetrics(accessToken: string, mlUserId: string, dateFrom: string, dateTo: string): Promise<MLMetricsData> {
        console.log(`[MLMetricsService] Fetching metrics from ${dateFrom} to ${dateTo}`);

        // As métricas gerais da conta são independentes de Product Ads.
        // Mantemos a busca em paralelo para que faturamento, conversão e visitas
        // continuem disponíveis mesmo se a conta não tiver anunciante de Ads.
        const commerceSummaryPromise = this.getCommerceSummary(accessToken, mlUserId, dateFrom, dateTo);

        try {
            // 1. Get Advertiser Info (including site_id)
            const advertiser = await this.getAdvertiserInfo(accessToken);
            if (!advertiser) {
                const commerceSummary = this.withMarketplaceCosts(await commerceSummaryPromise, 0);
                return {
                    summary: this.getEmptyMetrics(),
                    campaigns: [],
                    daily_data: [],
                    commerce_summary: commerceSummary,
                    partial: Boolean(commerceSummary.warnings?.length),
                    warnings: commerceSummary.warnings || []
                };
            }

            const { advertiser_id, site_id } = advertiser;
            const siteIdLower = site_id.toLowerCase();

            // 2. Get Campaigns, daily Ads data and account-wide metrics in parallel
            const [campaignsData, dailyData, commerceSummary] = await Promise.all([
                this.getCampaignsData(accessToken, siteIdLower, advertiser_id, dateFrom, dateTo),
                this.getDailyData(accessToken, siteIdLower, advertiser_id, dateFrom, dateTo),
                commerceSummaryPromise
            ]);

            // 3. Filter Active Campaigns
            const activeCampaigns = (campaignsData.results || []).filter((c: any) => c.status === 'active');

            console.log(`[MLMetricsService] Found ${activeCampaigns.length} active campaigns`);

            const summary = campaignsData.metrics_summary || this.getEmptyMetrics();

            const normalizedCommerceSummary = this.withMarketplaceCosts(commerceSummary, summary.cost);
            return {
                summary,
                campaigns: activeCampaigns,
                daily_data: dailyData,
                commerce_summary: normalizedCommerceSummary,
                partial: Boolean(normalizedCommerceSummary.warnings?.length),
                warnings: normalizedCommerceSummary.warnings || []
            };

        } catch (error: any) {
            console.error("Error in getMetrics:", error.response?.data || error.message);
            const commerceSummary = this.withMarketplaceCosts(await commerceSummaryPromise, 0);
            const warnings: MLMetricsWarning[] = [
                ...(commerceSummary.warnings || []),
                {
                    code: 'ADS_METRICS_UNAVAILABLE',
                    scope: 'advertising',
                    message: 'As métricas de publicidade estão temporariamente indisponíveis.',
                    fallback_used: 'empty_advertising_metrics'
                }
            ];
            return {
                summary: this.getEmptyMetrics(),
                campaigns: [],
                daily_data: [],
                commerce_summary: commerceSummary,
                partial: true,
                warnings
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
        const metrics = "CLICKS,PRINTS,COST,CPC,CTR,DIRECT_AMOUNT,INDIRECT_AMOUNT,TOTAL_AMOUNT,DIRECT_UNITS_QUANTITY,INDIRECT_UNITS_QUANTITY,UNITS_QUANTITY,DIRECT_ITEMS_QUANTITY,INDIRECT_ITEMS_QUANTITY,ADVERTISING_ITEMS_QUANTITY,ORGANIC_UNITS_QUANTITY,ORGANIC_UNITS_AMOUNT,ORGANIC_ITEMS_QUANTITY,ACOS,TACOS,SOV,CVR,ROAS";
        const normalizedSiteId = siteId.toUpperCase();
        const url = `${this.BASE_URL}/advertising/${normalizedSiteId}/advertisers/${advertiserId}/product_ads/ad_groups/search`;
        const limit = 800;

        try {
            const allAds: any[] = [];
            let offset = 0;
            let total = Number.POSITIVE_INFINITY;

            while (offset < total) {
                const response = await this.mlGet(url, {
                    headers: {
                        'Authorization': `Bearer ${accessToken}`,
                        'api-version': '2',
                        'Accept': 'application/json'
                    },
                    params: {
                        limit,
                        offset,
                        date_from: dateFrom,
                        date_to: dateTo,
                        metrics,
                        metrics_summary: true,
                        sort: 'desc',
                        sort_by: 'clicks'
                    }
                });

                const results = response.data?.results || [];
                allAds.push(...results);
                total = Number(response.data?.paging?.total ?? results.length);
                offset += results.length;
                if (results.length === 0 || results.length < limit) break;
            }

            const targetCampaignId = campaignId?.toString();
            const filteredAds = allAds.filter((ad: any) =>
                (!targetCampaignId || ad.campaign_id?.toString() === targetCampaignId) &&
                String(ad.status || '').toUpperCase() === 'ACTIVE'
            );

            console.log(`[MLMetricsService] ad_groups/search returned ${filteredAds.length} active ads for campaign ${campaignId || 'all'}`);

            return filteredAds.map((ad: any) => {
                const rawId = String(ad.id ?? ad.ad_group_external_id ?? '');
                const itemId = rawId.toUpperCase().startsWith(normalizedSiteId)
                    ? rawId
                    : `${normalizedSiteId}${rawId}`;

                return {
                    ...ad,
                    id: rawId,
                    item_id: itemId,
                    campaign_id: String(ad.campaign_id ?? ''),
                    status: String(ad.status || '').toUpperCase(),
                    permalink: ad.permalink || `https://produto.mercadolivre.com.br/${normalizedSiteId}-${rawId.replace(/^ML[A-Z]/i, '')}`,
                    metrics: ad.metrics || this.getEmptyMetrics()
                } as MLAd;
            });
        } catch (error: any) {
            console.error("Error in getAdsMetrics details:", error.response?.data || error.message);
            return [];
        }
    }

    private static async getCommerceSummary(accessToken: string, mlUserId: string, dateFrom: string, dateTo: string): Promise<MLCommerceSummary> {
        const [ordersSummary, visits] = await Promise.all([
            this.getOrdersSummary(accessToken, mlUserId, dateFrom, dateTo),
            this.getVisitsSummary(accessToken, mlUserId, dateFrom, dateTo)
        ]);

        return {
            revenue: ordersSummary.revenue,
            orders: ordersSummary.orders,
            units: ordersSummary.units,
            visits,
            conversion_rate: visits > 0 ? (ordersSummary.orders / visits) * 100 : 0,
            cancelled_orders: ordersSummary.cancelledOrders,
            cancelled_revenue: ordersSummary.cancelledRevenue,
            sale_fees: ordersSummary.saleFees,
            shipping_costs: ordersSummary.shippingCosts,
            ads_cost: 0,
            marketplace_costs: ordersSummary.saleFees + ordersSummary.shippingCosts,
            net_receivable: ordersSummary.netReceivable,
            warnings: ordersSummary.warnings
        };
    }

    private static async getOrdersSummary(
        accessToken: string,
        mlUserId: string,
        dateFrom: string,
        dateTo: string
    ): Promise<{
        revenue: number;
        orders: number;
        units: number;
        cancelledOrders: number;
        cancelledRevenue: number;
        saleFees: number;
        shippingCosts: number;
        netReceivable: number;
        warnings: MLMetricsWarning[];
    }> {
        const url = `${this.BASE_URL}/orders/search`;
        const limit = 50;
        const maxPages = 1000;
        const validOrderStatuses = new Set(['paid', 'partially_refunded']);
        const validPaymentStatuses = new Set(['approved', 'partially_refunded']);
        const orderKeys = new Set<string>();
        const paymentIds = new Set<string>();
        const reconciledPaymentIds = new Set<string>();
        const statusCounts: Record<string, number> = {};

        let orderRevenue = 0;
        let orderSaleFees = 0;
        let paymentGrossSales = 0;
        let paymentNetReceived = 0;
        let totalEligiblePaymentGross = 0;
        let units = 0;
        let fetchedOrders = 0;
        let rawRevenue = 0;
        let cancelledOrders = 0;
        let cancelledRevenue = 0;

        const roundMoney = (value: number) =>
            Math.round((Number(value) + Number.EPSILON) * 100) / 100;

        const moneyValue = (value: any): number => {
            const parsed = Number(value?.amount ?? value?.value ?? value ?? 0);
            return Number.isFinite(parsed) ? parsed : 0;
        };

        const processOrders = (orders: any[]) => {
            for (const order of orders) {
                fetchedOrders += 1;
                rawRevenue += moneyValue(order.total_amount);

                const status = String(order.status || 'unknown');
                statusCounts[status] = (statusCounts[status] || 0) + 1;

                if (status === 'cancelled') {
                    cancelledOrders += 1;
                    cancelledRevenue += moneyValue(order.total_amount);
                }
                if (!validOrderStatuses.has(status)) continue;

                orderRevenue += moneyValue(order.total_amount);
                orderSaleFees += (order.order_items || []).reduce(
                    (total: number, item: any) => total + moneyValue(item.sale_fee),
                    0
                );
                units += (order.order_items || []).reduce(
                    (total: number, item: any) => total + Number(item.quantity || 0),
                    0
                );

                for (const payment of order.payments || []) {
                    const paymentId = payment?.id ? String(payment.id) : '';
                    const paymentStatus = String(payment?.status || '');

                    if (
                        !paymentId ||
                        !validPaymentStatuses.has(paymentStatus) ||
                        paymentIds.has(paymentId)
                    ) {
                        continue;
                    }

                    paymentIds.add(paymentId);

                    const totalPaid = moneyValue(
                        payment.transaction_details?.total_paid_amount ??
                        payment.total_paid_amount ??
                        (
                            moneyValue(payment.transaction_amount) +
                            moneyValue(payment.shipping_cost)
                        )
                    );
                    const rawNetReceived =
                        payment.transaction_details?.net_received_amount;
                    const hasNetReceived =
                        rawNetReceived !== undefined &&
                        rawNetReceived !== null &&
                        Number.isFinite(Number(rawNetReceived));

                    if (totalPaid > 0) {
                        totalEligiblePaymentGross += totalPaid;
                    }

                    if (totalPaid > 0 && hasNetReceived) {
                        paymentGrossSales += totalPaid;
                        paymentNetReceived += moneyValue(rawNetReceived);
                        reconciledPaymentIds.add(paymentId);
                    }
                }

                // A tela de Métricas do ML contabiliza cada venda individual.
                // Não agrupamos por pack_id, mas pagamentos e envios são deduplicados.
                orderKeys.add(String(order.id));
            }
        };

        try {
            const commonConfig = {
                headers: {
                    'Authorization': `Bearer ${accessToken}`,
                    'Accept': 'application/json'
                },
                params: {
                    seller: mlUserId,
                    // A tela financeira do ML agrupa vendas concluídas no período.
                    'order.date_closed.from': `${dateFrom}T00:00:00.000-03:00`,
                    'order.date_closed.to': `${dateTo}T23:59:59.999-03:00`,
                    sort: 'date_asc',
                    limit
                }
            };

            const firstResponse = await this.mlGet(url, {
                ...commonConfig,
                params: { ...commonConfig.params, offset: 0 }
            });

            const firstResults = firstResponse.data?.results || [];
            processOrders(firstResults);

            const total = Number(firstResponse.data?.paging?.total || firstResults.length);
            const totalPages = Math.min(Math.ceil(total / limit), maxPages);

            const offsets: number[] = [];
            for (let page = 1; page < totalPages; page++) {
                offsets.push(page * limit);
            }

            const concurrency = 5;
            for (let i = 0; i < offsets.length; i += concurrency) {
                const chunk = offsets.slice(i, i + concurrency);
                const responses = await Promise.all(
                    chunk.map((offset) => this.mlGet(url, {
                        ...commonConfig,
                        params: { ...commonConfig.params, offset }
                    }))
                );

                for (const response of responses) {
                    processOrders(response.data?.results || []);
                }
            }

            if (Math.ceil(total / limit) > maxPages) {
                console.warn(`[MLMetricsService] Orders summary truncated after ${maxPages * limit} orders.`);
            }

            // Mantemos o carregamento principal livre de chamadas por venda.
            // O valor líquido usa os dados financeiros já presentes em cada pagamento.
            const usesPaymentReconciliation =
                paymentIds.size > 0 &&
                reconciledPaymentIds.size === paymentIds.size;

            const revenue = roundMoney(orderRevenue);
            const reconciledGrossShare = totalEligiblePaymentGross > 0
                ? Math.min(1, paymentGrossSales / totalEligiblePaymentGross)
                : 0;
            const fallbackRevenue = Math.max(
                0,
                revenue * (1 - reconciledGrossShare)
            );
            const fallbackSaleFees = Math.max(
                0,
                orderSaleFees * (1 - reconciledGrossShare)
            );
            const hybridNetReceived = roundMoney(
                paymentNetReceived +
                Math.max(0, fallbackRevenue - fallbackSaleFees)
            );

            // O detalhamento oficial de billing reúne tarifas de venda, envio,
            // custos Full, outras tarifas e descontos/bonificações por pedido.
            // São lotes de até 20 vendas, não uma requisição para cada venda.
            const billingDetails = await this.inspectOrderBillingDetails(
                accessToken,
                mlUserId,
                Array.from(orderKeys)
            );
            const hasCompleteBilling =
                billingDetails.coveredOrders === orderKeys.size &&
                billingDetails.coveredOrders > 0;
            const warnings: MLMetricsWarning[] = [];
            if (orderKeys.size > 0 && !hasCompleteBilling) {
                warnings.push({
                    code: 'BILLING_PARTIAL',
                    scope: 'billing',
                    message: 'Os custos do Mercado Livre foram calculados parcialmente com os dados financeiros disponíveis.',
                    fallback_used: 'payment_hybrid_fallback',
                    requested_items: orderKeys.size,
                    covered_items: billingDetails.coveredOrders
                });
            }
            const marketplaceDeductions = roundMoney(
                hasCompleteBilling
                    ? billingDetails.totalCharges
                    : Math.max(0, revenue - (
                        usesPaymentReconciliation
                            ? paymentNetReceived
                            : hybridNetReceived
                    ))
            );
            const netReceivable = roundMoney(
                Math.max(0, revenue - marketplaceDeductions)
            );
            const saleFees = marketplaceDeductions;
            const effectiveShippingCosts = 0;

            console.log('[MLMetricsAudit] Orders summary', JSON.stringify({
                date_from: dateFrom,
                date_to: dateTo,
                api_paging_total: total,
                fetched_orders: fetchedOrders,
                status_counts: statusCounts,
                raw_revenue: roundMoney(rawRevenue),
                included_sales: orderKeys.size,
                included_revenue: revenue,
                included_units: units,
                cancelled_orders: cancelledOrders,
                cancelled_revenue: roundMoney(cancelledRevenue),
                unique_payments: paymentIds.size,
                reconciled_payments: reconciledPaymentIds.size,
                payment_net_received: roundMoney(paymentNetReceived),
                fallback_revenue: roundMoney(fallbackRevenue),
                hybrid_net_received: roundMoney(hybridNetReceived),
                billing_covered_orders: billingDetails.coveredOrders,
                billing_total_charges: billingDetails.totalCharges,
                billing_charge_types: billingDetails.chargeTypes,
                calculation_source: hasCompleteBilling
                    ? 'billing_order_details'
                    : 'payment_hybrid_fallback',
                net_before_ads: netReceivable,
                payment_deductions: saleFees,
                shipping_costs: effectiveShippingCosts,
                financial_detail_requests: 0
            }));

            return {
                revenue,
                orders: orderKeys.size,
                units,
                cancelledOrders,
                cancelledRevenue: roundMoney(cancelledRevenue),
                saleFees,
                shippingCosts: effectiveShippingCosts,
                netReceivable,
                warnings
            };
        } catch (error: any) {
            if (error?.code === 'ML_BILLING_INCOMPLETE') throw error;
            console.error("Error fetching account orders summary:", error.response?.data || error.message);
            return {
                revenue: 0,
                orders: 0,
                units: 0,
                cancelledOrders: 0,
                cancelledRevenue: 0,
                saleFees: 0,
                shippingCosts: 0,
                netReceivable: 0,
                warnings: [{
                    code: 'ORDERS_UNAVAILABLE',
                    scope: 'orders',
                    message: 'As métricas de pedidos estão temporariamente indisponíveis.',
                    fallback_used: 'empty_orders_summary'
                }]
            };
        }
    }

    private static billingDetailsCache = new Map<string, {
        expiresAt: number;
        value: {
            totalCharges: number;
            coveredOrders: number;
            chargeTypes: Record<string, number>;
        };
    }>();

    private static billingDetailsInFlight = new Map<string, Promise<{
        totalCharges: number;
        coveredOrders: number;
        chargeTypes: Record<string, number>;
    }>>();

    private static async inspectOrderBillingDetails(
        accessToken: string,
        mlUserId: string,
        orderIds: string[]
    ): Promise<{
        totalCharges: number;
        coveredOrders: number;
        chargeTypes: Record<string, number>;
    }> {
        const empty = { totalCharges: 0, coveredOrders: 0, chargeTypes: {} };
        if (orderIds.length === 0) return empty;

        const cacheKey = `${mlUserId}:${orderIds.join(',')}`;
        const cached = this.billingDetailsCache.get(cacheKey);
        if (cached && cached.expiresAt > Date.now()) {
            console.log('[MLMetricsAudit] Billing cache hit', JSON.stringify({
                requested_orders: orderIds.length,
                covered_orders: cached.value.coveredOrders
            }));
            return cached.value;
        }

        let request = this.billingDetailsInFlight.get(cacheKey);
        if (!request) {
            request = this.fetchOrderBillingDetails(accessToken, mlUserId, orderIds)
                .then((value) => {
                    if (value.coveredOrders === orderIds.length) {
                        this.billingDetailsCache.set(cacheKey, {
                            expiresAt: Date.now() + 5 * 60 * 1000,
                            value
                        });
                    }
                    return value;
                })
                .finally(() => {
                    this.billingDetailsInFlight.delete(cacheKey);
                });
            this.billingDetailsInFlight.set(cacheKey, request);
        } else {
            console.log('[MLMetricsAudit] Reusing billing request in progress.');
        }

        return request;
    }

    private static async fetchOrderBillingDetails(
        accessToken: string,
        mlUserId: string,
        orderIds: string[]
    ): Promise<{
        totalCharges: number;
        coveredOrders: number;
        chargeTypes: Record<string, number>;
    }> {
        const empty = { totalCharges: 0, coveredOrders: 0, chargeTypes: {} };
        if (orderIds.length === 0) return empty;

        const endpoint =
            `${this.BASE_URL}/billing/integration/group/ML/order/details`;
        const batchSize = 20;
        const coveredOrderIds = new Set<string>();
        const chargeTypes: Record<string, number> = {};
        let totalCharges = 0;
        let successfulBatches = 0;
        let resumedBatches = 0;
        const context = getObservabilityContext();
        const checkpointRoutes = new Set([
            'worker:metrics-refresh',
            'worker:metrics-daily',
            'worker:metrics-backfill',
        ]);
        const jobId = context?.operation_id && checkpointRoutes.has(String(context.route))
            ? context.operation_id
            : undefined;
        const completedBatches = jobId
            ? await MetricsBillingBatchService.listCompleted(jobId)
            : new Map<number, MetricsBillingBatchResult>();

        const moneyValue = (value: any): number => {
            const parsed = Number(value?.amount ?? value?.value ?? value ?? 0);
            return Number.isFinite(parsed) ? parsed : 0;
        };
        const roundMoney = (value: number) =>
            Math.round((value + Number.EPSILON) * 100) / 100;
        const wait = (milliseconds: number) =>
            new Promise((resolve) => setTimeout(resolve, milliseconds));
        const applyBatch = (batch: MetricsBillingBatchResult) => {
            totalCharges += batch.totalCharges;
            for (const orderId of batch.coveredOrderIds) coveredOrderIds.add(orderId);
            for (const [type, amount] of Object.entries(batch.chargeTypes)) {
                chargeTypes[type] = (chargeTypes[type] || 0) + Number(amount || 0);
            }
        };

        for (let i = 0; i < orderIds.length; i += batchSize) {
            const batch = orderIds.slice(i, i + batchSize);
            const batchIndex = Math.floor(i / batchSize);
            const completed = completedBatches.get(batchIndex);
            if (completed && completed.orderIds.join(',') === batch.join(',')) {
                applyBatch(completed);
                resumedBatches += 1;
                continue;
            }
            let response: any = null;

            for (let attempt = 0; attempt < 2; attempt++) {
                try {
                    response = await MLGateway.execute({ bucket: 'billing', work: (decision) =>
                        axios.get(endpoint, {
                            headers: {
                                'Authorization': `Bearer ${accessToken}`,
                                'Accept': 'application/json',
                                'x-version': '2'
                            },
                            params: {
                                order_ids: batch.join(','),
                                seller_id: mlUserId
                            },
                            timeout: 5000,
                            __gateway: decision,
                        } as any),
                    });
                    break;
                } catch (error: any) {
                    const status = error.response?.status;
                    if (status >= 500 && attempt < 1) {
                        const retryAfterSeconds = Number(
                            error.response?.headers?.['retry-after'] || 0
                        );
                        await wait(
                            retryAfterSeconds > 0
                                ? retryAfterSeconds * 1000
                                : 400 * Math.pow(2, attempt)
                        );
                        continue;
                    }
                    console.warn('[MLMetricsAudit] Billing batch deferred to worker retry:', JSON.stringify({
                        batch_index: batchIndex,
                        status: status || null,
                        code: error?.code || null,
                    }));
                    throw new MetricsBillingIncompleteError(
                        `Billing batch ${batchIndex} must be retried.`,
                        { cause: error },
                    );
                }
            }

            if (!response) {
                throw new MetricsBillingIncompleteError(
                    `Billing batch ${batchIndex} did not return a response.`,
                );
            }

            if (response) {
                const batchCoveredOrderIds = new Set<string>();
                const batchChargeTypes: Record<string, number> = {};
                const batchDetailIds = new Set<string>();
                let batchTotalCharges = 0;
                for (const orderDetail of response.data?.results || []) {
                    batchCoveredOrderIds.add(String(orderDetail.order_id));

                    for (const detail of orderDetail.details || []) {
                        const charge = detail?.charge_info || {};
                        const detailId = String(
                            charge.detail_id ||
                            `${orderDetail.order_id}:${charge.detail_type}:${charge.detail_sub_type}:${charge.detail_amount}`
                        );
                        if (batchDetailIds.has(detailId)) continue;
                        batchDetailIds.add(detailId);

                        const amount = moneyValue(charge.detail_amount);
                        const discount = moneyValue(
                            detail?.discount_info?.discount_amount
                        );
                        const rebate = moneyValue(detail?.discount_info?.rebate);
                        const netCharge = Math.max(0, amount - discount - rebate);
                        const type = String(
                            charge.detail_sub_type ||
                            charge.detail_type ||
                            'other'
                        );

                        batchTotalCharges += netCharge;
                        batchChargeTypes[type] =
                            (batchChargeTypes[type] || 0) + netCharge;
                    }
                }

            if (batchCoveredOrderIds.size !== batch.length) {
                throw new MetricsBillingIncompleteError(
                    `Billing batch ${batchIndex} covered ${batchCoveredOrderIds.size} of ${batch.length} orders.`,
                );
                }

                const batchResult: MetricsBillingBatchResult = {
                    batchIndex,
                    orderIds: batch,
                    coveredOrderIds: Array.from(batchCoveredOrderIds),
                    totalCharges: roundMoney(batchTotalCharges),
                    chargeTypes: Object.fromEntries(
                        Object.entries(batchChargeTypes).map(([type, amount]) => [type, roundMoney(amount)]),
                    ),
                };
                if (jobId) await MetricsBillingBatchService.saveCompleted(jobId, batchResult);
                applyBatch(batchResult);
                successfulBatches += 1;
            }

            // O endpoint oficial limita rajadas. Espaçar os lotes evita 429.
        }

        totalCharges = roundMoney(totalCharges);
        for (const type of Object.keys(chargeTypes)) {
            chargeTypes[type] = roundMoney(chargeTypes[type]);
        }

        console.log('[MLMetricsAudit] Billing detail coverage', JSON.stringify({
            requested_orders: orderIds.length,
            covered_orders: coveredOrderIds.size,
            successful_batches: successfulBatches,
            resumed_batches: resumedBatches,
            batch_size: batchSize,
            total_charges: totalCharges,
            charge_types: chargeTypes
        }));

        return {
            totalCharges,
            coveredOrders: coveredOrderIds.size,
            chargeTypes
        };
    }

    private static async getPaymentFinancialDetails(
        accessToken: string,
        paymentIds: string[]
    ): Promise<Map<string, { grossSales: number; netReceived: number }>> {
        const details = new Map<string, { grossSales: number; netReceived: number }>();
        if (paymentIds.length === 0) return details;

        type PaymentProvider = {
            name: 'mercadopago' | 'mercadolibre_collections';
            buildUrl: (paymentId: string) => string;
        };

        const providers: PaymentProvider[] = [
            {
                name: 'mercadopago',
                buildUrl: (paymentId) =>
                    `https://api.mercadopago.com/v1/payments/${paymentId}`
            },
            {
                name: 'mercadolibre_collections',
                buildUrl: (paymentId) =>
                    `${this.BASE_URL}/collections/${paymentId}`
            }
        ];

        const parsePayment = (
            payment: any
        ): { grossSales: number; netReceived: number } | null => {
            const moneyValue = (value: any): number => {
                const parsed = Number(value?.amount ?? value?.value ?? value ?? 0);
                return Number.isFinite(parsed) ? parsed : 0;
            };

            const rawNetReceived =
                payment?.transaction_details?.net_received_amount ??
                payment?.net_received_amount;
            const hasNetReceived =
                rawNetReceived !== undefined &&
                rawNetReceived !== null &&
                Number.isFinite(Number(rawNetReceived));

            const totalPaid = moneyValue(
                payment?.transaction_details?.total_paid_amount ??
                payment?.total_paid_amount ??
                (
                    moneyValue(payment?.transaction_amount) +
                    moneyValue(payment?.shipping_cost)
                )
            );
            const refundedAmount = moneyValue(
                payment?.transaction_amount_refunded ??
                payment?.amount_refunded
            );

            if (!hasNetReceived || totalPaid <= 0) return null;

            return {
                grossSales: Math.max(0, totalPaid - refundedAmount),
                netReceived: moneyValue(rawNetReceived)
            };
        };

        const requestPayment = async (
            paymentId: string,
            provider: PaymentProvider
        ) => {
            const url = provider.buildUrl(paymentId);
            const config = {
                headers: {
                    'Authorization': `Bearer ${accessToken}`,
                    'Accept': 'application/json'
                },
                timeout: 10000
            };
            const response = provider.name === 'mercadolibre_collections'
                ? await this.mlGet(url, config)
                : await axios.get(url, config);

            return parsePayment(response.data);
        };

        // Testa um pagamento antes de disparar centenas de requisições.
        // Isso evita dobrar o volume quando um endpoint não está autorizado.
        const probePaymentId = paymentIds[0];
        let selectedProvider: PaymentProvider | null = null;
        let probeDetail: { grossSales: number; netReceived: number } | null = null;

        for (const provider of providers) {
            try {
                const parsed = await requestPayment(probePaymentId, provider);
                if (parsed) {
                    selectedProvider = provider;
                    probeDetail = parsed;
                    break;
                }
            } catch (error: any) {
                console.warn(
                    `[MLMetricsService] Payment provider ${provider.name} unavailable:`,
                    error.response?.status || error.message
                );
            }
        }

        if (!selectedProvider || !probeDetail) {
            console.warn('[MLMetricsAudit] No authorized payment detail provider.');
            return details;
        }

        details.set(probePaymentId, probeDetail);

        const remainingPaymentIds = paymentIds.slice(1);
        const concurrency = 8;
        let failedPayments = 0;

        for (let i = 0; i < remainingPaymentIds.length; i += concurrency) {
            const chunk = remainingPaymentIds.slice(i, i + concurrency);
            const results = await Promise.all(
                chunk.map(async (paymentId) => {
                    try {
                        const parsed = await requestPayment(
                            paymentId,
                            selectedProvider!
                        );
                        return { paymentId, parsed };
                    } catch (error: any) {
                        failedPayments += 1;
                        console.warn(
                            `[MLMetricsService] Payment detail unavailable for ${paymentId}:`,
                            error.response?.status || error.message
                        );
                        return { paymentId, parsed: null };
                    }
                })
            );

            for (const result of results) {
                if (result.parsed) {
                    details.set(result.paymentId, result.parsed);
                }
            }
        }

        console.log('[MLMetricsAudit] Payment detail coverage', JSON.stringify({
            provider: selectedProvider.name,
            requested_payments: paymentIds.length,
            reconciled_payments: details.size,
            failed_payments: failedPayments
        }));

        return details;
    }

    private static withMarketplaceCosts(
        commerceSummary: MLCommerceSummary,
        adsCost: number
    ): MLCommerceSummary {
        const normalizedAdsCost = Number(adsCost || 0);
        const marketplaceCosts =
            commerceSummary.sale_fees +
            commerceSummary.shipping_costs +
            normalizedAdsCost;

        return {
            ...commerceSummary,
            ads_cost: normalizedAdsCost,
            marketplace_costs: marketplaceCosts,
            // A tela "Você recebeu" do ML inclui tarifas e investimentos.
            net_receivable: Math.max(
                0,
                commerceSummary.net_receivable - normalizedAdsCost
            )
        };
    }

    private static async getShippingCosts(
        accessToken: string,
        mlUserId: string,
        shipmentIds: string[]
    ): Promise<number> {
        let total = 0;
        const concurrency = 8;

        const moneyValue = (value: any): number => {
            if (typeof value === 'number') return value;
            if (typeof value === 'string') return Number(value) || 0;
            return Number(value?.amount ?? value?.value ?? 0) || 0;
        };

        for (let i = 0; i < shipmentIds.length; i += concurrency) {
            const chunk = shipmentIds.slice(i, i + concurrency);
            const results = await Promise.all(
                chunk.map(async (shipmentId) => {
                    try {
                        const response = await this.mlGet(
                            `${this.BASE_URL}/shipments/${shipmentId}/costs`,
                            {
                                headers: {
                                    'Authorization': `Bearer ${accessToken}`,
                                    'Accept': 'application/json'
                                }
                            }
                        );

                        const senders = response.data?.senders || [];
                        const sellerCost = senders.find(
                            (sender: any) => String(sender.user_id) === String(mlUserId)
                        );

                        return moneyValue(sellerCost?.cost);
                    } catch (error: any) {
                        console.warn(
                            `[MLMetricsService] Shipping cost unavailable for ${shipmentId}:`,
                            error.response?.status || error.message
                        );
                        return 0;
                    }
                })
            );

            total += results.reduce((sum, value) => sum + value, 0);
        }

        return total;
    }

    private static async getVisitsSummary(accessToken: string, mlUserId: string, dateFrom: string, dateTo: string): Promise<number> {
        try {
            const url = `${this.BASE_URL}/users/${mlUserId}/items_visits`;
            const response = await this.mlGet(url, {
                headers: {
                    'Authorization': `Bearer ${accessToken}`,
                    'Accept': 'application/json'
                },
                params: {
                    date_from: dateFrom,
                    date_to: dateTo
                }
            });

            const totalVisits = Number(response.data?.total_visits || 0);
            console.log('[MLMetricsAudit] Visits summary', JSON.stringify({
                date_from: dateFrom,
                date_to: dateTo,
                total_visits: totalVisits
            }));
            return totalVisits;
        } catch (error: any) {
            console.error("Error fetching account visits summary:", error.response?.data || error.message);
            return 0;
        }
    }

    private static async getAdvertiserInfo(accessToken: string): Promise<{ advertiser_id: string, site_id: string } | null> {
        try {
            const url = `${this.BASE_URL}/advertising/advertisers?product_id=PADS`;
            const response = await this.mlGet(url, {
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

        const response = await this.mlGet(url, {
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
                metrics_summary: true
            }
        });

        return response.data;
    }

    private static async getDailyData(accessToken: string, siteId: string, advertiserId: string, dateFrom: string, dateTo: string) {
        const metrics = "clicks,prints,ctr,cost,cpc,acos,organic_units_quantity,organic_units_amount,organic_items_quantity,direct_items_quantity,indirect_items_quantity,advertising_items_quantity,cvr,roas,sov,direct_units_quantity,indirect_units_quantity,units_quantity,direct_amount,indirect_amount,total_amount";
        const url = `${this.BASE_URL}/advertising/${siteId}/advertisers/${advertiserId}/product_ads/campaigns/search`;

        const response = await this.mlGet(url, {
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
