import { createHash } from 'node:crypto';

export type MetricsDailyJob = Readonly<{
    ownerId: string;
    metricDate: string;
}>;

/**
 * Produz um UUID v5-like estável sem depender de extensão do banco.
 * A mesma conta/data mantém o mesmo operation_id em todas as retentativas.
 */
export function metricsDailyOperationId(ownerId: string, metricDate: string): string {
    const digest = createHash('sha256')
        .update(`metrics-daily:${ownerId}:${metricDate}`)
        .digest('hex');
    const variant = ((Number.parseInt(digest[16], 16) & 0x3) | 0x8).toString(16);
    const uuidHex = `${digest.slice(0, 12)}5${digest.slice(13, 16)}${variant}${digest.slice(17, 32)}`;

    return [
        uuidHex.slice(0, 8),
        uuidHex.slice(8, 12),
        uuidHex.slice(12, 16),
        uuidHex.slice(16, 20),
        uuidHex.slice(20, 32),
    ].join('-');
}
