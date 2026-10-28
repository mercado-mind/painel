import { Router } from "express";
import { authenticateUser, AuthenticatedRequest } from "../middlewares/authMiddleware";
import { requireAdmin } from "../middlewares/requireAdmin";
import { supabase } from "../config/supabase";
import { RobotSettings } from "../services/robotSettings";

/** Configuração do robô diário (somente admin). */
const router = Router();
router.use(authenticateUser);
router.use((req, res, next) => requireAdmin(req as AuthenticatedRequest, res, next));
router.use((_req, res, next) => { res.setHeader("Cache-Control", "private, no-store"); next(); });

router.get("/", async (_req, res) => {
    try {
        const { data: rows, error } = await supabase.from("robot_check_settings").select("key, label, description, ml_query, enabled, creates_task, threshold, sort, updated_by, updated_at").order("sort");
        if (error) throw error;
        const { data: last } = await supabase.from("robot_check_findings").select("run_day, created_at").order("created_at", { ascending: false }).limit(1);
        const lastDay = last?.[0]?.run_day ?? null;
        const counts: Record<string, { items: number; accounts: number }> = {};
        if (lastDay) {
            for (let from = 0; ; from += 1000) {
                const { data } = await supabase.from("robot_check_findings").select("check_key, owner_id").eq("run_day", lastDay).range(from, from + 999);
                for (const r of data || []) {
                    const c = (counts[r.check_key] ||= { items: 0, accounts: 0, _o: new Set<string>() } as any);
                    c.items++; (c as any)._o.add(r.owner_id); c.accounts = (c as any)._o.size;
                }
                if (!data || data.length < 1000) break;
            }
        }
        for (const c of Object.values(counts)) delete (c as any)._o;
        return res.json({ checks: rows || [], lastRun: last?.[0]?.created_at ?? null, lastRunDay: lastDay, counts });
    } catch { return res.status(503).json({ error: "Não foi possível ler a configuração do robô." }); }
});

router.put("/:key", async (req: any, res) => {
    const key = String(req.params.key);
    if (!/^[A-Z_]{3,60}$/.test(key)) return res.status(400).json({ error: "Configuração inválida." });
    const body = req.body || {};
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString(), updated_by: req.user?.email || null };
    if (typeof body.enabled === "boolean") patch.enabled = body.enabled;
    if (typeof body.creates_task === "boolean") patch.creates_task = body.creates_task;
    if (body.threshold && typeof body.threshold === "object") {
        const clean: Record<string, number> = {};
        for (const [k, v] of Object.entries(body.threshold)) { const n = Number(v); if (/^[a-z_]{2,40}$/.test(k) && Number.isFinite(n) && n >= 0 && n <= 100000) clean[k] = n; }
        patch.threshold = clean;
    }
    try {
        const { data, error } = await supabase.from("robot_check_settings").update(patch).eq("key", key).select("key").maybeSingle();
        if (error) throw error;
        if (!data) return res.status(404).json({ error: "Configuração não encontrada." });
        RobotSettings.resetCache();
        return res.json({ ok: true });
    } catch { return res.status(503).json({ error: "Não foi possível salvar." }); }
});

export default router;
