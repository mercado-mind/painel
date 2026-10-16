import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
    classifyPromotions, hasNoPromotionSignal, msUntilNextWindow, nightKey, shouldPause, windowState,
} from '../src/cerebro/promotionAuditPolicy';

// 2026-10-16T01:00Z = 22:00 em São Paulo (UTC-3).
const at = (iso: string) => new Date(iso);

test('janela abre às 22:00 e fecha às 05:00 (São Paulo)', () => {
    assert.equal(windowState(at('2026-10-16T00:59:00Z')).open, false);
    assert.equal(windowState(at('2026-10-16T01:00:00Z')).open, true);
    assert.equal(windowState(at('2026-10-16T07:59:00Z')).open, true);
    const closed = windowState(at('2026-10-16T08:00:00Z'));
    assert.equal(closed.open, false);
    assert.equal(closed.reason, 'fora_da_janela');
    assert.equal(closed.retryInMs, 17 * 60 * 60_000);
});

test('pausa de 03:00 a 03:50 para não disputar com o robô', () => {
    const paused = windowState(at('2026-10-16T06:10:00Z'));
    assert.equal(paused.open, false);
    assert.equal(paused.reason, 'pausa_robo');
    assert.equal(paused.retryInMs, 40 * 60_000);
    assert.equal(windowState(at('2026-10-16T06:50:00Z')).open, true);
});

test('a noite inteira usa a mesma chave de orçamento', () => {
    assert.equal(nightKey(at('2026-10-16T01:30:00Z')), nightKey(at('2026-10-16T07:30:00Z')));
    assert.equal(msUntilNextWindow(at('2026-10-16T08:00:00Z')), 17 * 60 * 60_000);
});

test('proteção pausa com 429 acima de 1% ou gateway lento', () => {
    assert.equal(shouldPause({ calls: 10, rateLimited: 5, gatewayWaitMsTotal: 0 }), null);
    assert.equal(shouldPause({ calls: 100, rateLimited: 1, gatewayWaitMsTotal: 0 }), null);
    assert.equal(shouldPause({ calls: 100, rateLimited: 2, gatewayWaitMsTotal: 0 }), 'excesso_429');
    assert.equal(shouldPause({ calls: 100, rateLimited: 0, gatewayWaitMsTotal: 100 * 31_000 }), 'gateway_lento');
});

test('classificação das promoções do item', () => {
    assert.equal(classifyPromotions([]), 'sem_promocao');
    assert.equal(classifyPromotions([{ status: 'candidate' }]), 'candidato');
    assert.equal(classifyPromotions([{ status: 'candidate' }, { status: 'pending' }]), 'pendente');
    assert.equal(classifyPromotions([{ status: 'started' }, { status: 'candidate' }]), 'participando');
    assert.equal(hasNoPromotionSignal(['Participe de uma promoção para receber mais visitas']), true);
    assert.equal(hasNoPromotionSignal(null), false);
});

test('rotas do CÉREBRO são somente leitura no ML, autenticadas e limitadas', () => {
    const routes = readFileSync(resolve(process.cwd(), 'src/routes/cerebroPromotionRoutes.ts'), 'utf8');
    assert.match(routes, /router\.use\(cerebroAuth, cerebroRateLimit\)/);
    assert.match(routes, /status\(423\)/);
    const service = readFileSync(resolve(process.cwd(), 'src/cerebro/promotionAuditService.ts'), 'utf8');
    assert.doesNotMatch(service, /MLApiClient\.(post|put|delete)/);
    assert.match(service, /priority: 'P3'/);
    assert.doesNotMatch(service, /select\([^)]*access_token/);
    const migration = readFileSync(resolve(process.cwd(), '../supabase/migrations/20261015220000_create_cerebro_promotion_audit.sql'), 'utf8');
    assert.match(migration, /enable row level security/i);
    assert.match(migration, /revoke all .* from anon, authenticated/i);
});
