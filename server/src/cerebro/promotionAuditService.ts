import { supabase } from '../config/supabase';
import { redis } from '../config/redis';
import { MLApiClient } from '../services/mlApiClient';
import { MLTokenService } from '../services/mlTokenService';
import { getObservabilityContext, runWithObservabilityContext } from '../utils/observability';
import { getCerebroPromotionAuditQueue } from '../queues/cerebroPromotionAuditQueue';
import {
    auditLimits, classifyPromotions, hasNoPromotionSignal, MLItemPromotion,
    msUntilNextWindow, nightKey, shouldPause, windowState,
} from './promotionAuditPolicy';

const JOBS = 'cerebro_promotion_audit_jobs';
const ITEMS = 'cerebro_promotion_audit_items';
const PACE_KEY = 'cerebro:promo:pace';
const budgetKey = (night: string) => `cerebro:promo:budget:${night}`;
const pausesKey = (night: string) => `cerebro:promo:pauses:${night}`;
const NIGHT_TTL_SECONDS = 36 * 60 * 60;
const RETENTION_DAYS = 30;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export type AuditMode = 'candidates' | 'all';

/** Auditoria noturna de promoções: somente GET no Mercado Livre, via gateway, faixa P3. */
export class CerebroPromotionAuditService {
    /** Cria o job de uma conta e o enfileira para a próxima abertura da janela. */
    static async createJob(ownerId: string, mode: AuditMode, requestedItemIds?: string[]) {
        const { data: account, error: accountError } = await supabase
            .from('ml_tokens')
            .select('owner_id, ml_user_id, client_name, refresh_fail_count')
            .eq('owner_id', ownerId)
            .order('updated_at', { ascending: false })
            .limit(1)
            .maybeSingle();
        if (accountError) throw new Error(`Erro ao buscar conta: ${accountError.message}`);
        if (!account) return { error: 'conta_nao_encontrada' as const };

        const itemIds = await this.selectItems(ownerId, mode, requestedItemIds);
        const tokenInvalid = Number(account.refresh_fail_count || 0) >= 3;

        await this.purgeOldResults();

        const { data: job, error } = await supabase.from(JOBS).insert({
            owner_id: ownerId,
            ml_user_id: account.ml_user_id,
            client_name: account.client_name,
            mode,
            item_ids: itemIds,
            total: itemIds.length,
            status: tokenInvalid ? 'skipped' : (itemIds.length ? 'queued' : 'done'),
            status_reason: tokenInvalid ? 'token_invalido' : (itemIds.length ? null : 'sem_itens'),
            finished_at: tokenInvalid || !itemIds.length ? new Date().toISOString() : null,
        }).select('id, status, status_reason, total').single();
        if (error) throw new Error(`Erro ao criar job: ${error.message}`);

        if (job.status === 'queued') {
            const window = windowState(new Date());
            await getCerebroPromotionAuditQueue().add('audit', { auditJobId: job.id }, {
                jobId: job.id, delay: window.open ? 0 : window.retryInMs,
            });
        }
        return { job };
    }

    /** Anúncios ativos da conta; em "candidates", só os com o sinal de "sem promoção" no banco. */
    private static async selectItems(ownerId: string, mode: AuditMode, requested?: string[]) {
        const active: string[] = [];
        for (let from = 0; ; from += 1_000) {
            const { data, error } = await supabase.from('ml_listings')
                .select('item_id').eq('owner_id', ownerId).eq('status', 'active')
                .range(from, from + 999);
            if (error) throw new Error(`Erro ao listar anúncios: ${error.message}`);
            active.push(...(data || []).map((row: any) => String(row.item_id)));
            if (!data || data.length < 1_000) break;
        }
        let items = requested?.length ? active.filter((id) => requested.includes(id)) : active;
        if (mode === 'all') return items;

        const signaled = new Set<string>();
        for (let i = 0; i < items.length; i += 500) {
            const { data, error } = await supabase.from('ml_item_health_cache')
                .select('item_id, health_pending_titles').eq('owner_id', ownerId)
                .in('item_id', items.slice(i, i + 500));
            if (error) throw new Error(`Erro ao ler saúde: ${error.message}`);
            for (const row of data || []) {
                if (hasNoPromotionSignal((row as any).health_pending_titles)) signaled.add(String((row as any).item_id));
            }
        }
        items = items.filter((id) => signaled.has(id));
        return items;
    }

    private static async purgeOldResults() {
        const cutoff = new Date(Date.now() - RETENTION_DAYS * 24 * 60 * 60_000).toISOString();
        await supabase.from(JOBS).delete().lt('created_at', cutoff);
    }

    private static async reschedule(auditJobId: string, delayMs: number) {
        await getCerebroPromotionAuditQueue().add('audit', { auditJobId }, {
            jobId: `${auditJobId}:${Date.now()}`, delay: delayMs,
        });
    }

    private static async update(auditJobId: string, values: Record<string, unknown>) {
        await supabase.from(JOBS).update({ ...values, updated_at: new Date().toISOString() }).eq('id', auditJobId);
    }

    /** Garante no máximo 1 chamada por intervalo para todo o CÉREBRO, mesmo com várias réplicas. */
    private static async paceTurn() {
        while (true) {
            const reserved = await redis.set(PACE_KEY, '1', 'PX', auditLimits.minIntervalMs, 'NX');
            if (reserved) return;
            await wait(200);
        }
    }

    static async budget(date = new Date()) {
        const night = nightKey(date);
        const used = Number(await redis.get(budgetKey(night)) || 0);
        const pauses = Number(await redis.get(pausesKey(night)) || 0);
        return {
            night,
            window: windowState(date),
            used,
            remaining: Math.max(0, auditLimits.nightlyCallBudget - used),
            pauses,
            max_pauses: auditLimits.maxPausesPerNight,
        };
    }

    /** Processa um job a partir do cursor salvo; pausa e reagenda sem perder progresso. */
    static async process(auditJobId: string) {
        const { data: job, error } = await supabase.from(JOBS).select('*').eq('id', auditJobId).maybeSingle();
        if (error) throw new Error(`Erro ao ler job: ${error.message}`);
        if (!job || ['done', 'failed', 'skipped'].includes(job.status)) return;

        const window = windowState(new Date());
        if (!window.open) {
            await this.update(auditJobId, { status: 'paused', status_reason: window.reason });
            await this.reschedule(auditJobId, window.retryInMs);
            return;
        }

        const night = nightKey(new Date());
        if (Number(await redis.get(pausesKey(night)) || 0) >= auditLimits.maxPausesPerNight) {
            await this.update(auditJobId, { status: 'paused', status_reason: 'protecao_noite_encerrada' });
            await this.reschedule(auditJobId, msUntilNextWindow(new Date()));
            return;
        }

        let accessToken: string;
        try {
            ({ accessToken } = await MLTokenService.getValidAccessToken(job.owner_id, job.owner_id));
        } catch {
            await this.update(auditJobId, { status: 'skipped', status_reason: 'token_invalido', finished_at: new Date().toISOString() });
            return;
        }

        await this.update(auditJobId, {
            status: 'running', status_reason: null, started_at: job.started_at || new Date().toISOString(),
        });

        const itemIds: string[] = job.item_ids || [];
        const sample = { calls: 0, rateLimited: 0, gatewayWaitMsTotal: 0 };
        const totals = {
            ml_calls: Number(job.ml_calls || 0), rate_limited: Number(job.rate_limited || 0),
            errors: Number(job.errors || 0), gateway_wait_ms_total: Number(job.gateway_wait_ms_total || 0),
        };
        let cursor = Number(job.cursor || 0);
        const checkpoint = () => this.update(auditJobId, { cursor, ...totals });

        await runWithObservabilityContext({
            request_id: `cerebro-promotion-audit:${auditJobId}`,
            owner_id: job.owner_id,
            route: 'worker:cerebro-promotion-audit',
            method: 'JOB',
            priority: 'P3',
            execution_class: 'BACKGROUND',
        }, async () => {
            while (cursor < itemIds.length) {
                const turnWindow = windowState(new Date());
                if (!turnWindow.open) {
                    await checkpoint();
                    await this.update(auditJobId, { status: 'paused', status_reason: turnWindow.reason });
                    await this.reschedule(auditJobId, turnWindow.retryInMs);
                    return;
                }

                const used = await redis.incr(budgetKey(night));
                if (used === 1) await redis.expire(budgetKey(night), NIGHT_TTL_SECONDS);
                if (used > auditLimits.nightlyCallBudget) {
                    await checkpoint();
                    await this.update(auditJobId, { status: 'paused', status_reason: 'orcamento_da_noite' });
                    await this.reschedule(auditJobId, msUntilNextWindow(new Date()));
                    return;
                }

                await this.paceTurn();
                const itemId = itemIds[cursor];
                const row = await this.checkItem(auditJobId, job.owner_id, itemId, accessToken, sample, totals);
                if (row === 'token_revogado') {
                    await checkpoint();
                    await this.update(auditJobId, { status: 'skipped', status_reason: 'token_invalido', finished_at: new Date().toISOString() });
                    return;
                }
                cursor += 1;

                if (cursor % auditLimits.checkpointEvery === 0) {
                    await checkpoint();
                    const reason = shouldPause(sample);
                    if (reason) {
                        const pauses = await redis.incr(pausesKey(night));
                        if (pauses === 1) await redis.expire(pausesKey(night), NIGHT_TTL_SECONDS);
                        await this.update(auditJobId, { status: 'paused', status_reason: reason, pauses: Number(job.pauses || 0) + 1 });
                        await this.reschedule(auditJobId, auditLimits.protectionPauseMs);
                        return;
                    }
                }
            }

            await checkpoint();
            await this.update(auditJobId, {
                status: 'done', status_reason: null, finished_at: new Date().toISOString(),
                summary: await this.summarize(auditJobId),
            });
        });
    }

    private static async checkItem(
        auditJobId: string, ownerId: string, itemId: string, accessToken: string,
        sample: { calls: number; rateLimited: number; gatewayWaitMsTotal: number },
        totals: { ml_calls: number; rate_limited: number; errors: number; gateway_wait_ms_total: number },
    ): Promise<'ok' | 'token_revogado'> {
        const startedAt = Date.now();
        let promotions: MLItemPromotion[] = [];
        let mlStatus: string;
        let errorText: string | null = null;

        try {
            const response = await MLApiClient.get(`/seller-promotions/items/${encodeURIComponent(itemId)}?app_version=v2`, {
                headers: { Authorization: `Bearer ${accessToken}` },
            });
            const body = response.data;
            promotions = (Array.isArray(body) ? body : body?.results || []).map((p: any) => ({
                id: p.id, type: p.type, status: p.status, price: p.price, original_price: p.original_price,
            }));
            mlStatus = classifyPromotions(promotions);
        } catch (error: any) {
            const status = Number(error?.response?.status || 0);
            if (status === 401 || status === 403) return 'token_revogado';
            if (status === 404) {
                mlStatus = 'sem_promocao';
            } else {
                if (status === 429) { sample.rateLimited += 1; totals.rate_limited += 1; }
                totals.errors += 1;
                mlStatus = 'erro';
                errorText = status ? `http_${status}` : String(error?.code || 'erro_rede');
            }
        }

        const waitMs = Number(getObservabilityContext()?.gateway_wait_ms ?? (Date.now() - startedAt));
        sample.calls += 1;
        sample.gatewayWaitMsTotal += waitMs;
        totals.ml_calls += 1;
        totals.gateway_wait_ms_total += waitMs;

        const { data: health } = await supabase.from('ml_item_health_cache')
            .select('health_pending_titles').eq('owner_id', ownerId).eq('item_id', itemId).maybeSingle();

        await supabase.from(ITEMS).upsert({
            job_id: auditJobId,
            owner_id: ownerId,
            item_id: itemId,
            db_signal_no_promo: hasNoPromotionSignal((health as any)?.health_pending_titles),
            ml_status: mlStatus,
            promotions,
            error: errorText,
            checked_at: new Date().toISOString(),
        });
        return 'ok';
    }

    private static async summarize(auditJobId: string) {
        const counts: Record<string, number> = {};
        let divergences = 0;
        for (let from = 0; ; from += 1_000) {
            const { data } = await supabase.from(ITEMS).select('ml_status, db_signal_no_promo')
                .eq('job_id', auditJobId).range(from, from + 999);
            for (const row of data || []) {
                counts[row.ml_status] = (counts[row.ml_status] || 0) + 1;
                const mlNoPromo = row.ml_status === 'sem_promocao' || row.ml_status === 'candidato';
                if (row.ml_status !== 'erro' && row.db_signal_no_promo !== mlNoPromo) divergences += 1;
            }
            if (!data || data.length < 1_000) break;
        }
        return { ...counts, divergencias_banco_x_ml: divergences };
    }

    static async getJob(auditJobId: string) {
        const { data } = await supabase.from(JOBS)
            .select('id, owner_id, client_name, mode, status, status_reason, cursor, total, ml_calls, rate_limited, errors, pauses, gateway_wait_ms_total, summary, created_at, started_at, finished_at')
            .eq('id', auditJobId).maybeSingle();
        if (!data) return null;
        const avgWait = data.ml_calls ? Math.round(Number(data.gateway_wait_ms_total) / data.ml_calls) : 0;
        return { ...data, avg_gateway_wait_ms: avgWait };
    }

    static async getResult(auditJobId: string, cursor: number, limit: number) {
        const { data, error } = await supabase.from(ITEMS)
            .select('item_id, db_signal_no_promo, ml_status, promotions, error, checked_at')
            .eq('job_id', auditJobId).order('item_id').range(cursor, cursor + limit - 1);
        if (error) throw new Error(`Erro ao ler resultado: ${error.message}`);
        const rows = data || [];
        return { items: rows, next_cursor: rows.length === limit ? cursor + limit : null };
    }
}
