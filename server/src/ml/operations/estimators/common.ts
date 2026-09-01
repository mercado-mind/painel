import { OperationEstimate } from '../types';

export function nonNegativeInteger(value: unknown, fallback = 0): number {
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return fallback;
    return Math.max(0, Math.floor(parsed));
}

export function createEstimate(
    items: number,
    byEndpoint: Readonly<Record<string, number>>,
    estimatedDurationMs: number,
    confidence: number,
): OperationEstimate {
    const normalizedEndpoints = Object.fromEntries(
        Object.entries(byEndpoint).map(([endpoint, count]) => [
            endpoint,
            nonNegativeInteger(count),
        ]),
    );
    const total = Object.values(normalizedEndpoints)
        .reduce((sum, count) => sum + count, 0);

    return Object.freeze({
        items: nonNegativeInteger(items),
        estimatedRequests: Object.freeze({
            total,
            byEndpoint: Object.freeze(normalizedEndpoints),
        }),
        estimatedDurationMs: nonNegativeInteger(estimatedDurationMs),
        confidence: Math.min(1, Math.max(0, confidence)),
    });
}

