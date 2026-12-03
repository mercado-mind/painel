import { Router } from "express";
import { authenticateUser, AuthenticatedRequest } from "../middlewares/authMiddleware";
import { requireAdmin } from "../middlewares/requireAdmin";
import { supabase } from "../config/supabase";
import { readCfg, writeCfg } from "../services/comercialData";
import { BASE_COMUM, BASE_VERSAO, CICLO, COMPARATIVO, FONTES, FRENTES, todosOsIds } from "../services/publicidade/base";
import { JANELAS_VALIDAS, PUB_REVISOES_KEY, aplicarRevisao, resumoDaColeta, type Revisoes } from "../services/publicidade/revisao";

/**
 * Publicidade (somente admin): base do Agente de Publicidade, revisão da base e leitura da coleta diária.
 * Só lê o banco do painel. A única gravação é a revisão dos itens (crm_config, chave pub_revisoes).
 * Nenhuma chamada ao Mercado Livre sai daqui.
 */
const falha = (onde: string, error: unknown) => console.error(`[PUBLICIDADE] ${onde}:`, String((error as any)?.message || error).slice(0, 200));
const router = Router();
router.use(authenticateUser);
router.use((req, res, next) => requireAdmin(req as AuthenticatedRequest, res, next));
router.use((_req, res, next) => { res.setHeader("Cache-Control", "private, no-store"); next(); });

router.get("/base", async (_req, res) => {
    try {
        const revisoes = await readCfg<Revisoes>(PUB_REVISOES_KEY, {});
        return res.json({ versao: BASE_VERSAO, frentes: FRENTES, baseComum: BASE_COMUM, comparativo: COMPARATIVO, ciclo: CICLO, fontes: FONTES, revisoes });
    } catch (e) { falha("base", e); return res.status(503).json({ error: "Não foi possível ler a base de Publicidade." }); }
});

/** Marca um item da base como conferido, a corrigir ou em dúvida, com nota. status vazio limpa a marcação. */
router.put("/revisao", async (req, res) => {
    try {
        const atual = await readCfg<Revisoes>(PUB_REVISOES_KEY, {});
        const por = String((req as AuthenticatedRequest).user?.email || "admin");
        const out = aplicarRevisao(atual, req.body, todosOsIds(), por, new Date());
        if ("error" in out) return res.status(400).json({ error: out.error });
        await writeCfg(PUB_REVISOES_KEY, out.revisoes);
        return res.json({ revisoes: out.revisoes });
    } catch (e) { falha("revisao", e); return res.status(503).json({ error: "Não foi possível salvar a revisão." }); }
});

/** Estado da coleta diária: uma linha por conta e janela (sem os anúncios). */
router.get("/coleta", async (_req, res) => {
    try {
        const { data, error } = await supabase.from("ads_agent_inbox")
            .select("owner_id,janela,date_from,date_to,status,error,warnings,duration_ms,collected_at,totals:payload->totals,coverage:payload->coverage");
        if (error) throw error;
        const owners = [...new Set((data || []).map(r => String(r.owner_id)))];
        const nomes = new Map<string, string>();
        if (owners.length) {
            const { data: tokens, error: tokenError } = await supabase.from("ml_tokens").select("owner_id,client_name").in("owner_id", owners);
            if (tokenError) throw tokenError;
            for (const t of tokens || []) if (t.client_name) nomes.set(String(t.owner_id), String(t.client_name));
        }
        return res.json(resumoDaColeta((data || []) as any[], nomes, new Date()));
    } catch (e) { falha("coleta", e); return res.status(503).json({ error: "Não foi possível ler a coleta." }); }
});

/** Campanhas e anúncios coletados de uma conta numa janela. */
router.get("/coleta/:ownerId", async (req, res) => {
    const ownerId = String(req.params.ownerId || "");
    const janela = String(req.query.janela || "7d");
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(ownerId)) return res.status(400).json({ error: "Conta inválida." });
    if (!JANELAS_VALIDAS.includes(janela)) return res.status(400).json({ error: "Janela inválida." });
    try {
        const { data, error } = await supabase.from("ads_agent_inbox")
            .select("owner_id,janela,date_from,date_to,status,error,warnings,collected_at,payload")
            .eq("owner_id", ownerId).eq("janela", janela).maybeSingle();
        if (error) throw error;
        if (!data) return res.status(404).json({ error: "Sem coleta para esta conta e janela." });
        const p: any = data.payload || {};
        return res.json({ ...data, payload: undefined, campaigns: p.campaigns || [], ads: p.ads || [], totals: p.totals || null, coverage: p.coverage || null });
    } catch (e) { falha("coleta/conta", e); return res.status(503).json({ error: "Não foi possível ler a coleta desta conta." }); }
});

export default router;
