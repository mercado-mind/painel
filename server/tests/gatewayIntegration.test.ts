import assert from 'node:assert/strict';
import { after, beforeEach, test } from 'node:test';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { redis } from '../src/config/redis';
import { MLGateway, MLGatewayError } from '../src/ml/gateway/mlGateway';
import { runWithObservabilityContext } from '../src/utils/observability';
import { MLPriceService } from '../src/services/mlPriceService';
import { MLApiClient } from '../src/services/mlApiClient';
import { MLTokenService } from '../src/services/mlTokenService';

const gatewayKeys = [
    'ml:gateway:global:next_at',
    'ml:gateway:global:cooldown_until',
    'ml:gateway:global:pending',
    'ml:gateway:global:promoted_turn_blocked',
];

function participant(label: string, priority: 'P1' | 'P3', resultKey: string): Promise<void> {
    return new Promise((resolve, reject) => {
        const child = spawn(process.execPath, [
            '--import',
            'tsx',
            join(process.cwd(), 'tests/helpers/gatewayProcessParticipant.ts'),
        ], {
            env: {
                ...process.env,
                GATEWAY_TEST_LABEL: label,
                GATEWAY_TEST_PRIORITY: priority,
                GATEWAY_TEST_RESULT_KEY: resultKey,
                ML_GLOBAL_MIN_INTERVAL_MS: '200',
                ML_GLOBAL_MAX_WAIT_MS: '10000',
            },
            stdio: ['ignore', 'pipe', 'pipe'],
        });
        let stderr = '';
        child.stderr.on('data', (chunk) => { stderr += String(chunk); });
        child.on('error', reject);
        child.on('exit', (code) => code === 0
            ? resolve()
            : reject(new Error(`Participante ${label} saiu com ${code}: ${stderr}`)));
    });
}

function execute(priority: 'P1' | 'P2' | 'P3' | 'P4', work: () => Promise<string>) {
    return runWithObservabilityContext({
        request_id: `gateway-integration:${priority}:${Date.now()}`,
        priority,
        execution_class: priority === 'P1' || priority === 'P2' ? 'DIRECT' : 'ASYNC',
    }, () => MLGateway.execute({ bucket: 'global', work: async () => work() }));
}

beforeEach(async () => {
    process.env.ML_GLOBAL_MIN_INTERVAL_MS = '200';
    process.env.ML_GLOBAL_MAX_WAIT_MS = '5000';
    await redis.del(...gatewayKeys);
});

after(async () => {
    await redis.del(...gatewayKeys);
    await redis.quit();
});

test('coordena o espaçamento global entre chamadas concorrentes', async () => {
    const starts: number[] = [];
    await Promise.all([1, 2, 3].map(() => execute('P2', async () => {
        starts.push(Date.now());
        return 'ok';
    })));

    starts.sort((a, b) => a - b);
    assert.equal(starts.length, 3);
    assert.ok(starts[1] - starts[0] >= 170, `intervalo 1 foi ${starts[1] - starts[0]}ms`);
    assert.ok(starts[2] - starts[1] >= 170, `intervalo 2 foi ${starts[2] - starts[1]}ms`);
});

test('P1 passa antes de P3 quando ambas aguardam orçamento', async () => {
    await redis.set('ml:gateway:global:next_at', String(Date.now() + 350), 'PX', 1000);
    const order: string[] = [];

    const p3 = execute('P3', async () => {
        order.push('P3');
        return 'P3';
    });
    await new Promise((resolve) => setTimeout(resolve, 30));
    const p1 = execute('P1', async () => {
        order.push('P1');
        return 'P1';
    });

    await Promise.all([p3, p1]);
    assert.deepEqual(order, ['P1', 'P3']);
});

test('duas instâncias independentes compartilham prioridade e orçamento', async () => {
    const resultKey = `ml:gateway:test:process-order:${Date.now()}`;
    await redis.del(resultKey);
    await redis.set('ml:gateway:global:next_at', String(Date.now() + 3000), 'PX', 5000);

    try {
        const p3 = participant('P3', 'P3', resultKey);
        await new Promise((resolve) => setTimeout(resolve, 100));
        const p1 = participant('P1', 'P1', resultKey);
        await Promise.all([p3, p1]);
        assert.deepEqual(await redis.lrange(resultKey, 0, -1), ['P1', 'P3']);
    } finally {
        await redis.del(resultKey);
    }
});

test('429 cria cooldown compartilhado respeitado pela próxima chamada', async () => {
    await assert.rejects(
        execute('P2', async () => {
            const error: any = new Error('rate limited');
            error.response = { status: 429, headers: { 'retry-after': '1' } };
            throw error;
        }),
    );

    const startedAt = Date.now();
    await execute('P1', async () => 'ok');
    assert.ok(Date.now() - startedAt >= 850, `cooldown foi apenas ${Date.now() - startedAt}ms`);
});

test('falha fechada quando o Redis fica indisponível', async () => {
    const original = redis.eval.bind(redis);
    (redis as any).eval = async () => {
        throw new Error('redis unavailable (simulated)');
    };

    try {
        await assert.rejects(
            execute('P1', async () => 'não deve executar'),
            (error: any) => error instanceof MLGatewayError && error.code === 'ML_GATEWAY_UNAVAILABLE',
        );
    } finally {
        (redis as any).eval = original;
    }
});

test('deduplica consultas repetidas de preço por owner e item', async () => {
    const ownerId = `gateway-price-cache-${Date.now()}`;
    const itemId = 'MLB1234567890';
    const resultKey = `singleflight:result:ml:item-price:${ownerId}:${itemId}`;
    const originalGet = MLApiClient.get;
    const originalToken = MLTokenService.getValidAccessToken;
    let outboundCalls = 0;

    (MLTokenService as any).getValidAccessToken = async () => ({ accessToken: 'test-token' });
    (MLApiClient as any).get = async () => {
        outboundCalls += 1;
        return { data: { prices: [{ amount: 120 }, { amount: 99 }] } };
    };

    try {
        const [first, second] = await Promise.all([
            MLPriceService.getMultipleItemPrices('user', ownerId, [itemId]),
            MLPriceService.getMultipleItemPrices('user', ownerId, [itemId]),
        ]);

        assert.equal(outboundCalls, 1);
        assert.equal(first[0]?.price, 99);
        assert.equal(second[0]?.price, 99);
    } finally {
        (MLApiClient as any).get = originalGet;
        (MLTokenService as any).getValidAccessToken = originalToken;
        await redis.del(resultKey, `lock:singleflight:ml:item-price:${ownerId}:${itemId}`);
    }
});
