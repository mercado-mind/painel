import { redis } from '../../src/config/redis';
import { MLGateway } from '../../src/ml/gateway/mlGateway';
import { runWithObservabilityContext } from '../../src/utils/observability';

const label = process.env.GATEWAY_TEST_LABEL || 'unknown';
const priority = process.env.GATEWAY_TEST_PRIORITY || 'P3';
const resultKey = process.env.GATEWAY_TEST_RESULT_KEY;

async function main() {
    if (!resultKey) throw new Error('GATEWAY_TEST_RESULT_KEY ausente');
    await runWithObservabilityContext({
        request_id: `gateway-process:${label}`,
        priority,
        execution_class: priority === 'P1' || priority === 'P2' ? 'DIRECT' : 'ASYNC',
    }, () => MLGateway.execute({
        bucket: 'global',
        work: async () => {
            await redis.rpush(resultKey, label);
            return label;
        },
    }));
}

main()
    .catch((error) => {
        console.error(error);
        process.exitCode = 1;
    })
    .finally(async () => {
        await redis.quit().catch(() => undefined);
        process.exit(process.exitCode || 0);
    });
