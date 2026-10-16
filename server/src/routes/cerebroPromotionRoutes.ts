import { Router } from 'express';
import { cerebroAuth, cerebroRateLimit } from '../cerebro/cerebroAuth';
import { CerebroPromotionAuditService } from '../cerebro/promotionAuditService';
import { windowState } from '../cerebro/promotionAuditPolicy';

/** Rotas do CÉREBRO: somente leitura de promoções, somente à noite. */
const router = Router();
router.use(cerebroAuth, cerebroRateLimit);

const UUID = /^[0-9a-f-]{36}$/i;

router.post('/audits', async (req, res) => {
    const window = windowState(new Date());
    if (!window.open) return res.status(423).json({ error: window.reason, retry_in_ms: window.retryInMs });

    const ownerId = String(req.body?.owner_id || '');
    const mode = req.body?.mode === 'all' ? 'all' : 'candidates';
    const itemIds = Array.isArray(req.body?.item_ids)
        ? req.body.item_ids.map(String).filter((id: string) => /^MLB\d+$/.test(id)).slice(0, 5_000)
        : undefined;
    if (!UUID.test(ownerId)) return res.status(400).json({ error: 'owner_id_invalido' });

    try {
        const result = await CerebroPromotionAuditService.createJob(ownerId, mode, itemIds);
        if ('error' in result) return res.status(404).json({ error: result.error });
        return res.status(202).json({ job_id: result.job.id, status: result.job.status, status_reason: result.job.status_reason, total: result.job.total });
    } catch (error: any) {
        console.error('[CEREBRO] Falha ao criar auditoria:', error.message);
        return res.status(500).json({ error: 'falha_ao_criar' });
    }
});

router.get('/audits/:jobId', async (req, res) => {
    if (!UUID.test(req.params.jobId)) return res.status(400).json({ error: 'job_id_invalido' });
    const job = await CerebroPromotionAuditService.getJob(req.params.jobId);
    return job ? res.json(job) : res.status(404).json({ error: 'nao_encontrado' });
});

router.get('/audits/:jobId/result', async (req, res) => {
    if (!UUID.test(req.params.jobId)) return res.status(400).json({ error: 'job_id_invalido' });
    const cursor = Math.max(0, Number(req.query.cursor) || 0);
    const limit = Math.min(500, Math.max(1, Number(req.query.limit) || 200));
    try {
        return res.json(await CerebroPromotionAuditService.getResult(req.params.jobId, cursor, limit));
    } catch (error: any) {
        console.error('[CEREBRO] Falha ao ler resultado:', error.message);
        return res.status(500).json({ error: 'falha_ao_ler' });
    }
});

router.get('/budget', async (_req, res) => {
    return res.json(await CerebroPromotionAuditService.budget());
});

export default router;
