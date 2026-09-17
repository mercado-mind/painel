export const SCALABLE_AUDIT_FEATURE_FLAG = 'ML_SCALABLE_AUDIT_ENABLED';
export const AUDIT_OUTBOX_WRITE_FLAG = 'ML_AUDIT_OUTBOX_WRITE_ENABLED';
export const OUTBOX_SIMULATION_FLAG = 'ML_CLICKUP_OUTBOX_SIMULATION_ENABLED';
export const PILOT_DELIVERY_FLAG = 'ML_CLICKUP_OUTBOX_PILOT_DELIVERY_ENABLED';
export const DEVELOPMENT_SUPABASE_REF = 'xixiqxoxrhgmwarczrfb';

export function isScalableAuditEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
    return String(env[SCALABLE_AUDIT_FEATURE_FLAG] || '').trim().toLowerCase() === 'true';
}

export function getDevelopmentPilotDeliveryOwner(env: NodeJS.ProcessEnv = process.env): string | null {
    if (String(env[PILOT_DELIVERY_FLAG] || '').trim().toLowerCase() !== 'true') return null;
    let projectRef = '';
    try { projectRef = new URL(env.SUPABASE_URL || '').hostname.split('.')[0]; } catch { return null; }
    const ownerId = String(env.ML_CLICKUP_OUTBOX_PILOT_OWNER_ID || '').trim();
    return projectRef === DEVELOPMENT_SUPABASE_REF
        && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(ownerId)
        ? ownerId : null;
}

export function isDevelopmentOutboxSimulationEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
    if (String(env[OUTBOX_SIMULATION_FLAG] || '').trim().toLowerCase() !== 'true') return false;
    try {
        return new URL(env.SUPABASE_URL || '').hostname.split('.')[0] === DEVELOPMENT_SUPABASE_REF;
    } catch {
        return false;
    }
}

export function isDevelopmentAuditOutboxWriteEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
    if (String(env[AUDIT_OUTBOX_WRITE_FLAG] || '').trim().toLowerCase() !== 'true') return false;
    try {
        return new URL(env.SUPABASE_URL || '').hostname.split('.')[0] === DEVELOPMENT_SUPABASE_REF;
    } catch {
        return false;
    }
}
