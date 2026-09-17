import { createHash } from 'node:crypto';
import { AuditAccountDiagnostics } from './mlAuditAccountDiagnosticsService';

export type PerformanceIssuePreview = {
    quality: Array<{ itemId: string; keys: string[] }>;
    experience: string[];
};

export type OutboxCommandPreview = {
    idempotencyKey: string;
    itemId: string;
    issueType: string;
    commandType: 'PREVIEW_AUDIT_TASK';
};

const ACCOUNT_ISSUES: Array<[keyof AuditAccountDiagnostics, string]> = [
    ['moderations', 'MODERATION'],
    ['competition', 'COMPETITION'],
    ['categoryDivergence', 'INCORRECT_CATEGORY'],
    ['fullLowHealth', 'FULL_INVENTORY_LOW_HEALTH'],
    ['priceDivergence', 'PRICE_DIVERGENCE'],
];

function commandKey(ownerId: string, itemId: string, issueType: string, issueVersion: string): string {
    return createHash('sha256').update(
        [ownerId, itemId, 'PREVIEW_AUDIT_TASK', issueType, issueVersion].join('|'),
    ).digest('hex');
}

export function buildAuditOutboxPreview(input: {
    ownerId: string;
    issueVersion: string;
    account: AuditAccountDiagnostics;
    performance: PerformanceIssuePreview;
}): OutboxCommandPreview[] {
    const pairs: Array<{ itemId: string; issueType: string }> = [];
    for (const [key, issueType] of ACCOUNT_ISSUES) {
        for (const itemId of input.account[key]) pairs.push({ itemId, issueType });
    }
    for (const issue of input.performance.quality) {
        for (const key of issue.keys) pairs.push({ itemId: issue.itemId, issueType: `QUALITY_${key}` });
    }
    for (const itemId of input.performance.experience) {
        pairs.push({ itemId, issueType: 'PURCHASE_EXPERIENCE_ISSUE' });
    }

    const unique = new Map<string, { itemId: string; issueType: string }>();
    for (const pair of pairs) unique.set(`${pair.itemId}|${pair.issueType}`, pair);
    return [...unique.values()].sort((a, b) =>
        a.issueType.localeCompare(b.issueType) || a.itemId.localeCompare(b.itemId))
        .map(({ itemId, issueType }) => ({
            itemId,
            issueType,
            commandType: 'PREVIEW_AUDIT_TASK',
            idempotencyKey: commandKey(input.ownerId, itemId, issueType, input.issueVersion),
        }));
}

export function summarizePreview(commands: OutboxCommandPreview[]): Record<string, number> {
    return commands.reduce<Record<string, number>>((summary, command) => {
        summary[command.issueType] = (summary[command.issueType] || 0) + 1;
        return summary;
    }, {});
}
