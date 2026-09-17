import dotenv from 'dotenv';
import { auditRoundJobId, closeMLAuditQueue, getMLAuditQueue } from './queues/mlAuditQueue';
import { redis } from './config/redis';
import { isScalableAuditEnabled } from './services/mlAuditFeature';
import { MLAuditRunStore } from './services/mlAuditRunStore';
import { supabase } from './config/supabase';

dotenv.config();

async function main() {
    const ownerId = process.env.ML_SCALABLE_AUDIT_PILOT_OWNER_ID?.trim();
    if (!isScalableAuditEnabled() || !ownerId || !/^[0-9a-f-]{36}$/i.test(ownerId)) {
        throw new Error('Configure a flag e um ML_SCALABLE_AUDIT_PILOT_OWNER_ID UUID para o piloto manual.');
    }
    const { data: account, error } = await supabase.from('ml_tokens')
        .select('ml_user_id, health_threshold, experience_threshold')
        .eq('owner_id', ownerId)
        .single();
    if (error) throw error;
    const run = await MLAuditRunStore.start({
        runDate: new Date().toISOString().slice(0, 10),
        runType: 'manual',
        source: 'manual',
        metadata: { pilotOwnerId: ownerId, mode: 'shadow-performance', clickupEnabled: false,
            mlUserId: account.ml_user_id,
            thresholds: { health: account.health_threshold ?? 60,
                experience: account.experience_threshold ?? 100 } },
    });
    const first = { runId: run.run_id, ownerId, round: 1 };
    await getMLAuditQueue().add('audit-round', first, { jobId: auditRoundJobId(first) });
    console.log(`[AUDIT] Piloto enfileirado: run=${run.run_id}, owner=${ownerId}. ClickUp desativado.`);
}

main().catch((error) => { console.error(error); process.exitCode = 1; })
    .finally(async () => { await closeMLAuditQueue(); redis.disconnect(); });
