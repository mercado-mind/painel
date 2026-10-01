// Pure classification equivalent to the performance portion of MLRobotService.
// No ClickUp or database side effects: safe for shadow comparisons.
export const MONITORED_QUALITY_KEYS = [
    'UP_PROMOTIONS',
    'UP_PRICE',
    'UP_PICTURES',
    'UP_TECHNICAL_SPECIFICATIONS_MAIN',
    'UP_GTIN',
] as const;

export interface PerformanceThresholds {
    health: number;
    experience: number;
}

export interface PerformanceDiagnosis {
    itemId: string;
    qualityIssue: null | {
        itemId: string;
        pendingVariables: Array<{ key: string; title: string; score: number | undefined }>;
        score: number;
    };
    purchaseExperienceIssue: null | {
        itemId: string;
        color: string | undefined;
        value: number;
        summary: string | undefined;
    };
}

export function monitoredQualityKey(key: unknown): key is typeof MONITORED_QUALITY_KEYS[number] {
    return typeof key === 'string' && MONITORED_QUALITY_KEYS.some((monitored) => monitored === key);
}

export function diagnosePerformance(
    itemId: string,
    performance: any,
    experience: any | null,
    thresholds: PerformanceThresholds,
): PerformanceDiagnosis {
    const pendingVariables: NonNullable<PerformanceDiagnosis['qualityIssue']>['pendingVariables'] = [];
    for (const bucket of performance?.buckets || []) {
        for (const variable of bucket.variables || []) {
            if (variable.status !== 'COMPLETED' && monitoredQualityKey(variable.key)) {
                pendingVariables.push({ key: variable.key, title: variable.title, score: variable.score });
            }
        }
    }

    const score = performance?.score || 0;
    const value = experience?.reputation?.value ?? 100;
    return {
        itemId,
        qualityIssue: pendingVariables.length > 0 && score < thresholds.health
            ? { itemId, pendingVariables, score }
            : null,
        purchaseExperienceIssue: experience && value < thresholds.experience
            ? {
                itemId,
                color: experience.reputation?.color,
                value,
                summary: experience.metrics_details?.problems?.[0]?.level_three?.title?.text
                    || experience.title?.text,
            }
            : null,
    };
}
