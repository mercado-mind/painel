import dotenv from 'dotenv';

dotenv.config();

type QueueEnvironment = {
    QUEUE_NAMESPACE?: string;
    SUPABASE_URL?: string;
    NODE_ENV?: string;
};

const sanitizeNamespace = (value: string): string => value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');

export function resolveQueueNamespace(env: QueueEnvironment = process.env as QueueEnvironment): string {
    const explicitNamespace = sanitizeNamespace(env.QUEUE_NAMESPACE || '');
    if (explicitNamespace) return explicitNamespace;

    if (env.SUPABASE_URL) {
        try {
            const hostname = new URL(env.SUPABASE_URL).hostname;
            const projectRef = sanitizeNamespace(hostname.split('.')[0] || '');
            if (projectRef) return projectRef;
        } catch {
            // The fallback below keeps local/test processes usable with an invalid URL.
        }
    }

    return sanitizeNamespace(env.NODE_ENV || '') || 'local';
}

export const QUEUE_NAMESPACE = resolveQueueNamespace();

// BullMQ reserves ':' internally, so use a double dash between namespace/name.
export const scopedQueueName = (baseName: string): string =>
    `${QUEUE_NAMESPACE}--${baseName}`;

export const CLIENT_AUDIT_QUEUE = scopedQueueName('client-audit-queue');
export const SCALABLE_AUDIT_CLIENT_QUEUE = scopedQueueName('ml-audit-clients-v1');
export const COMMERCE_DAILY_CLIENT_QUEUE = scopedQueueName('ml-commerce-daily-clients-v1');
export const COMMERCE_DAILY_SCHEDULER_QUEUE = scopedQueueName('ml-commerce-daily-scheduler-v1');
export const WEEKLY_ITEM_SNAPSHOT_QUEUE = scopedQueueName('ml-weekly-item-snapshot-v1');
export const PERFORMANCE_BATCH_QUEUE = scopedQueueName('performance-batch-queue');
export const PRICING_BATCH_QUEUE = scopedQueueName('pricing-batch-queue');
export const PRICING_IMPORT_QUEUE = scopedQueueName('pricing-import-queue');
