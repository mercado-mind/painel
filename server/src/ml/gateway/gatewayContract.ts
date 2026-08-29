export const mlGatewayBuckets = ['global', 'billing'] as const;
export type MLGatewayBucket = typeof mlGatewayBuckets[number];

export type MLGatewayDecision = Readonly<{
    bucket: MLGatewayBucket;
    waitMs: number;
    cooldownApplied: boolean;
    priority: string;
    lane: string;
    originalRank: number;
    effectiveRank: number;
    promoted: boolean;
}>;

export type MLGatewayCommand<T> = Readonly<{
    bucket: MLGatewayBucket;
    work: (decision: MLGatewayDecision) => Promise<T>;
}>;

